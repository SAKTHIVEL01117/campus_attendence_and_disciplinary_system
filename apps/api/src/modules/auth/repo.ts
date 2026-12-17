import { eq } from "drizzle-orm";
import { sessions, users, userRoles, type CoreDb } from "@campus/db";
import { nowUtcIso } from "@campus/shared";

export async function findUserByLoginId(db: CoreDb, loginId: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.loginId, loginId))
    .limit(1);
  return user ?? null;
}

export async function findUserById(db: CoreDb, userId: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user ?? null;
}

export async function getUserRoles(db: CoreDb, userId: string) {
  return db.select().from(userRoles).where(eq(userRoles.userId, userId));
}

export async function createSession(
  db: CoreDb,
  input: {
    tokenHash: string;
    userId: string;
    deviceId: string | null;
    expiresAt: string;
  }
) {
  const now = nowUtcIso();
  await db.insert(sessions).values({
    tokenHash: input.tokenHash,
    userId: input.userId,
    deviceId: input.deviceId,
    createdAt: now,
    lastSeenAt: now,
    expiresAt: input.expiresAt,
    revokedAt: null,
  });
}

export async function revokeSessionByHash(db: CoreDb, tokenHash: string) {
  await db
    .update(sessions)
    .set({ revokedAt: nowUtcIso() })
    .where(eq(sessions.tokenHash, tokenHash));
}

export async function updateUserPassword(
  db: CoreDb,
  userId: string,
  passwordHash: string
) {
  await db
    .update(users)
    .set({ passwordHash, mustChangePassword: 0 })
    .where(eq(users.id, userId));
}

export async function saveUserTotpSecret(
  db: CoreDb,
  userId: string,
  totpSecretEnc: string
) {
  await db
    .update(users)
    .set({ totpSecretEnc })
    .where(eq(users.id, userId));
}
