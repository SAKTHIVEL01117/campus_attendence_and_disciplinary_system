import type { MiddlewareHandler } from "hono";
import { and, eq } from "drizzle-orm";
import { createCoreDb, idempotencyKeys } from "@campus/db";
import { nowUtcIso } from "@campus/shared";
import { AppError } from "../lib/errors";
import type { AppEnv } from "../types";

const WRITE_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

/**
 * Deduplicates write requests carrying an Idempotency-Key header per user.
 */
export const idempotencyMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!WRITE_METHODS.has(c.req.method)) {
    return next();
  }
  const key = c.req.header("idempotency-key")?.trim();
  if (!key) {
    return next();
  }
  if (key.length > 128) {
    throw new AppError(422, "VALIDATION_ERROR", "Idempotency-Key is too long.");
  }

  const user = c.get("user");
  if (!user) {
    return next();
  }

  const db = createCoreDb(c.env.DB);
  const scopedKey = `${c.req.method}:${c.req.path}:${key}`;
  const [existing] = await db
    .select()
    .from(idempotencyKeys)
    .where(and(eq(idempotencyKeys.key, scopedKey), eq(idempotencyKeys.userId, user.id)))
    .limit(1);

  if (existing) {
    const parsed = JSON.parse(existing.response) as {
      status: number;
      body: unknown;
    };
    return c.json(parsed.body, parsed.status as 200);
  }

  await next();

  if (c.res.status >= 200 && c.res.status < 300) {
    const cloned = c.res.clone();
    const text = await cloned.text();
    try {
      const body = JSON.parse(text) as unknown;
      await db
        .insert(idempotencyKeys)
        .values({
          key: scopedKey,
          userId: user.id,
          response: JSON.stringify({ status: c.res.status, body }),
          createdAt: nowUtcIso(),
        })
        .onConflictDoNothing();
    } catch {
      // Ignore non-JSON responses
    }
  }
};
