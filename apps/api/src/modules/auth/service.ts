import { and, eq, ne, isNull } from "drizzle-orm";
import { rateLimits, sessions, type CoreDb } from "@campus/db";
import {
  nowUtcIso,
  TOTP_REQUIRED_ROLES,
  PERMISSION_MATRIX,
  type Role,
  type Permission,
} from "@campus/shared";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateOpaqueToken,
  generateTotpSecret,
  hashPassword,
  sha256Hex,
  signHmacToken,
  verifyHmacToken,
  verifyPassword,
  verifyTotpCode,
} from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { writeAuditLog } from "../audit/repo";
import * as repo from "./repo";

const MAX_FAILURES = 5;
const LOCK_MS = 10 * 60 * 1000;

export function clearRateLimitForTests(): void {
  // No-op: rate limits are stored in D1 per test database
}

async function checkRateLimit(db: CoreDb, key: string): Promise<void> {
  const [entry] = await db
    .select()
    .from(rateLimits)
    .where(eq(rateLimits.key, key))
    .limit(1);
  if (entry?.lockedUntil && entry.lockedUntil > nowUtcIso()) {
    throw new AppError(
      429,
      "TOO_MANY_ATTEMPTS",
      "Too many failed attempts. Try again later."
    );
  }
}

async function recordFailure(db: CoreDb, key: string): Promise<void> {
  const now = nowUtcIso();
  const [existing] = await db
    .select()
    .from(rateLimits)
    .where(eq(rateLimits.key, key))
    .limit(1);
  const prevCount =
    existing?.lockedUntil && existing.lockedUntil <= now ? 0 : (existing?.attempts ?? 0);
  const attempts = prevCount + 1;
  const lockedUntil =
    attempts >= MAX_FAILURES ? new Date(Date.now() + LOCK_MS).toISOString() : null;

  await db
    .insert(rateLimits)
    .values({ key, attempts, lockedUntil, updatedAt: now })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: { attempts, lockedUntil, updatedAt: now },
    });
}

async function clearFailures(db: CoreDb, key: string): Promise<void> {
  await db.delete(rateLimits).where(eq(rateLimits.key, key));
}

async function verifyTurnstileIfConfigured(
  token: string | undefined,
  secret: string | undefined
): Promise<void> {
  if (!secret) return;
  if (!token) {
    throw new AppError(422, "TURNSTILE_REQUIRED", "Human check is required.");
  }
  const form = new URLSearchParams({ secret, response: token });
  const res = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    { method: "POST", body: form }
  );
  const body = (await res.json()) as { success?: boolean };
  if (!body.success) {
    throw new AppError(422, "TURNSTILE_FAILED", "Human check failed.");
  }
}

async function issueSession(
  db: CoreDb,
  userId: string,
  platform: "web" | "android" | "ios"
) {
  const rawToken = generateOpaqueToken();
  const tokenHash = await sha256Hex(rawToken);
  const ttlMs =
    platform === "web" ? 8 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  const deviceId = platform === "web" ? null : `${platform}-client`;

  await repo.createSession(db, {
    tokenHash,
    userId,
    deviceId,
    expiresAt,
  });

  return { rawToken, expiresAt };
}

export async function login(
  db: CoreDb,
  input: {
    loginId: string;
    password: string;
    platform: "web" | "android" | "ios";
    turnstileToken?: string;
    turnstileSecret?: string;
    totpKeyHex?: string;
    ip?: string | null;
  }
) {
  const rateKey = `login:${input.loginId}`;
  await checkRateLimit(db, rateKey);
  await verifyTurnstileIfConfigured(input.turnstileToken, input.turnstileSecret);

  const user = await repo.findUserByLoginId(db, input.loginId);
  if (!user) {
    await recordFailure(db, rateKey);
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid login ID or password.");
  }

  if (user.status !== "active") {
    throw new AppError(401, "ACCOUNT_DISABLED", "This account is disabled.");
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    await recordFailure(db, rateKey);
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid login ID or password.");
  }

  await clearFailures(db, rateKey);
  const roles = await repo.getUserRoles(db, user.id);
  const primary = roles[0];
  if (!primary) {
    throw new AppError(403, "NO_ROLE", "No role assigned to this account.");
  }

  const role = primary.role as Role;
  if (TOTP_REQUIRED_ROLES.has(role) && user.totpSecretEnc) {
    if (!input.totpKeyHex) {
      throw new AppError(500, "CONFIG_ERROR", "TOTP encryption key missing.");
    }
    const challengeToken = await signHmacToken(
      {
        sub: user.id,
        platform: input.platform,
        exp: Date.now() + 5 * 60 * 1000,
      },
      input.totpKeyHex
    );
    return {
      requiresTotp: true as const,
      challengeToken,
    };
  }

  const session = await issueSession(db, user.id, input.platform);
  await writeAuditLog(db, {
    actorId: user.id,
    action: "auth.login",
    entity: "users",
    entityId: user.id,
    ip: input.ip ?? null,
  });

  return {
    requiresTotp: false as const,
    token: session.rawToken,
    expiresAt: session.expiresAt,
    mustChangePassword: user.mustChangePassword === 1,
    totpSetupRequired: TOTP_REQUIRED_ROLES.has(role) && !user.totpSecretEnc,
    user: {
      id: user.id,
      loginId: user.loginId,
      name: user.name,
      role,
      campusId: primary.campusId,
      departmentId: primary.departmentId,
    },
  };
}

export async function verifyTotpLogin(
  db: CoreDb,
  input: {
    challengeToken: string;
    code: string;
    totpKeyHex: string;
    ip?: string | null;
  }
) {
  const payload = await verifyHmacToken<{
    sub: string;
    platform: "web" | "android" | "ios";
    exp: number;
  }>(input.challengeToken, input.totpKeyHex);

  if (!payload || payload.exp <= Date.now()) {
    throw new AppError(401, "CHALLENGE_EXPIRED", "Verification expired. Sign in again.");
  }

  const totpRateKey = `totp:${payload.sub}`;
  await checkRateLimit(db, totpRateKey);

  const user = await repo.findUserById(db, payload.sub);
  if (!user || user.status !== "active" || !user.totpSecretEnc) {
    throw new AppError(401, "INVALID_CHALLENGE", "Unable to verify code.");
  }

  const secret = await decryptTotpSecret(user.totpSecretEnc, input.totpKeyHex);
  const ok = await verifyTotpCode(secret, input.code);
  if (!ok) {
    await recordFailure(db, totpRateKey);
    throw new AppError(401, "INVALID_TOTP", "Invalid 6-digit code.");
  }
  await clearFailures(db, totpRateKey);

  const roles = await repo.getUserRoles(db, user.id);
  const primary = roles[0];
  if (!primary) {
    throw new AppError(403, "NO_ROLE", "No role assigned.");
  }

  const session = await issueSession(db, user.id, payload.platform);
  await writeAuditLog(db, {
    actorId: user.id,
    action: "auth.totp_login",
    entity: "users",
    entityId: user.id,
    ip: input.ip ?? null,
  });

  return {
    platform: payload.platform,
    token: session.rawToken,
    expiresAt: session.expiresAt,
    mustChangePassword: user.mustChangePassword === 1,
    user: {
      id: user.id,
      loginId: user.loginId,
      name: user.name,
      role: primary.role as Role,
      campusId: primary.campusId,
      departmentId: primary.departmentId,
    },
  };
}

export async function setupTotp(
  db: CoreDb,
  userId: string,
  loginId: string,
  totpKeyHex: string,
  currentCode?: string
) {
  const existing = await repo.findUserById(db, userId);
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found.");
  }
  if (existing.totpSecretEnc) {
    if (!currentCode) {
      throw new AppError(
        409,
        "TOTP_ALREADY_ENABLED",
        "Current 6-digit code is required to reset two-factor authentication."
      );
    }
    const prevSecret = await decryptTotpSecret(existing.totpSecretEnc, totpKeyHex);
    const valid = await verifyTotpCode(prevSecret, currentCode);
    if (!valid) {
      throw new AppError(401, "INVALID_TOTP", "Current 6-digit code is invalid.");
    }
  }
  const secret = generateTotpSecret();
  const encrypted = await encryptTotpSecret(secret, totpKeyHex);
  const setupToken = await signHmacToken(
    {
      sub: userId,
      enc: encrypted,
      exp: Date.now() + 10 * 60 * 1000,
    },
    totpKeyHex
  );
  const uri = `otpauth://totp/CampusSystem:${encodeURIComponent(loginId)}?secret=${secret}&issuer=CampusSystem`;
  return { secret, uri, setupToken };
}

export async function confirmTotpSetup(
  db: CoreDb,
  input: {
    userId: string;
    setupToken: string;
    code: string;
    totpKeyHex: string;
    ip?: string | null;
  }
) {
  const payload = await verifyHmacToken<{
    sub: string;
    enc: string;
    exp: number;
  }>(input.setupToken, input.totpKeyHex);

  if (!payload || payload.sub !== input.userId || payload.exp <= Date.now()) {
    throw new AppError(401, "CHALLENGE_EXPIRED", "Setup expired. Start again.");
  }

  const confirmRateKey = `totp-confirm:${input.userId}`;
  await checkRateLimit(db, confirmRateKey);

  const secret = await decryptTotpSecret(payload.enc, input.totpKeyHex);
  const valid = await verifyTotpCode(secret, input.code);
  if (!valid) {
    await recordFailure(db, confirmRateKey);
    throw new AppError(401, "INVALID_TOTP", "Invalid 6-digit code.");
  }
  await clearFailures(db, confirmRateKey);

  await repo.saveUserTotpSecret(db, input.userId, payload.enc);
  await writeAuditLog(db, {
    actorId: input.userId,
    action: "auth.totp_enabled",
    entity: "users",
    entityId: input.userId,
    ip: input.ip ?? null,
  });
  return { enabled: true };
}

export async function changePassword(
  db: CoreDb,
  input: {
    userId: string;
    currentPassword: string;
    newPassword: string;
    currentSessionTokenHash?: string;
    ip?: string | null;
  }
) {
  const user = await repo.findUserById(db, input.userId);
  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found.");
  }
  const matches = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!matches) {
    throw new AppError(401, "INVALID_PASSWORD", "Current password is incorrect.");
  }
  const nextHash = await hashPassword(input.newPassword);
  await repo.updateUserPassword(db, user.id, nextHash);
  if (input.currentSessionTokenHash) {
    await db
      .update(sessions)
      .set({ revokedAt: nowUtcIso() })
      .where(
        and(
          eq(sessions.userId, user.id),
          ne(sessions.tokenHash, input.currentSessionTokenHash),
          isNull(sessions.revokedAt)
        )
      );
  }
  await writeAuditLog(db, {
    actorId: user.id,
    action: "auth.change_password",
    entity: "users",
    entityId: user.id,
    ip: input.ip ?? null,
  });
  return { changed: true };
}

export function buildPermissionsMap(role: Role): Record<Permission, string> {
  const out = {} as Record<Permission, string>;
  for (const [perm, byRole] of Object.entries(PERMISSION_MATRIX)) {
    out[perm as Permission] = byRole[role];
  }
  return out;
}
