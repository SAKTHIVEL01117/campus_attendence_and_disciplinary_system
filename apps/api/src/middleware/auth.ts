import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { eq, isNull, and } from "drizzle-orm";
import { createCoreDb, sessions, users, userRoles } from "@campus/db";
import {
  nowUtcIso,
  TOTP_REQUIRED_ROLES,
  type Role,
} from "@campus/shared";
import { sha256Hex } from "../lib/crypto";
import { AppError } from "../lib/errors";
import type { AppEnv, AuthUser } from "../types";

export const SESSION_COOKIE_NAME = "campus_session";

const ALLOWED_ON_PASSWORD_RESET = new Set([
  "/api/v1/auth/change-password",
  "/api/v1/auth/logout",
  "/api/v1/me",
]);

const ALLOWED_ON_TOTP_SETUP = new Set([
  "/api/v1/auth/totp/setup",
  "/api/v1/auth/totp/confirm",
  "/api/v1/auth/change-password",
  "/api/v1/auth/logout",
  "/api/v1/me",
]);

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const bearer = c.req.header("authorization")?.replace(/^Bearer\s+/i, "");
  const cookieToken = getCookie(c, SESSION_COOKIE_NAME);
  const token = bearer || cookieToken;

  if (!token) {
    throw new AppError(401, "UNAUTHENTICATED", "Sign in required.");
  }

  const tokenHash = await sha256Hex(token);
  const db = createCoreDb(c.env.DB);
  const now = nowUtcIso();

  const [row] = await db
    .select({
      sessionTokenHash: sessions.tokenHash,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
      deviceId: sessions.deviceId,
      userId: users.id,
      loginId: users.loginId,
      name: users.name,
      email: users.email,
      mustChangePassword: users.mustChangePassword,
      status: users.status,
      totpSecretEnc: users.totpSecretEnc,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)))
    .limit(1);

  if (!row || row.expiresAt <= now) {
    throw new AppError(401, "SESSION_EXPIRED", "Session is invalid or expired.");
  }

  if (row.status !== "active") {
    throw new AppError(401, "ACCOUNT_DISABLED", "Account is disabled.");
  }

  const roles = await db
    .select({
      role: userRoles.role,
      campusId: userRoles.campusId,
      departmentId: userRoles.departmentId,
    })
    .from(userRoles)
    .where(eq(userRoles.userId, row.userId));

  const primary = roles[0];
  if (!primary) {
    throw new AppError(403, "NO_ROLE", "No role assigned to this account.");
  }

  if (
    row.mustChangePassword === 1 &&
    !ALLOWED_ON_PASSWORD_RESET.has(c.req.path)
  ) {
    throw new AppError(
      403,
      "PASSWORD_CHANGE_REQUIRED",
      "You must change your password before continuing."
    );
  }

  const role = primary.role as Role;
  if (
    TOTP_REQUIRED_ROLES.has(role) &&
    !row.totpSecretEnc &&
    !ALLOWED_ON_TOTP_SETUP.has(c.req.path)
  ) {
    throw new AppError(
      403,
      "TOTP_SETUP_REQUIRED",
      "Two-factor authentication must be configured before continuing."
    );
  }

  const lastSeenMs = Date.parse(row.lastSeenAt);
  if (!Number.isFinite(lastSeenMs) || Date.now() - lastSeenMs > 5 * 60 * 1000) {
    const nextExpiry = row.deviceId
      ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      : row.expiresAt;

    await db
      .update(sessions)
      .set({ lastSeenAt: now, expiresAt: nextExpiry })
      .where(eq(sessions.tokenHash, tokenHash));
  }

  const authUser: AuthUser = {
    id: row.userId,
    loginId: row.loginId,
    name: row.name,
    email: row.email,
    role: primary.role as Role,
    campusId: primary.campusId,
    departmentId: primary.departmentId,
    mustChangePassword: row.mustChangePassword === 1,
    hasTotp: Boolean(row.totpSecretEnc),
    sessionTokenHash: tokenHash,
  };

  c.set("user", authUser);
  return next();
};
