import { Hono } from "hono";
import { and, desc, eq, gt, lt } from "drizzle-orm";
import { createCoreDb, notifications } from "@campus/db";
import { CursorQuerySchema, nowUtcIso } from "@campus/shared";
import { AppError, decodeCursor, encodeCursor, ok, okList } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import type { AppEnv } from "../../types";

export const notificationsRoutes = new Hono<AppEnv>();

notificationsRoutes.use("/notifications*", requireAuth);

notificationsRoutes.get("/notifications", async (c) => {
  const user = c.get("user");
  const queryParsed = CursorQuerySchema.safeParse(c.req.query());
  if (!queryParsed.success) {
    throw new AppError(422, "VALIDATION_ERROR", "Invalid pagination query.");
  }
  const { cursor, direction, limit } = queryParsed.data;
  const decoded = decodeCursor(cursor);
  const db = createCoreDb(c.env.DB);

  const conditions = [eq(notifications.userId, user.id)];
  if (decoded) {
    conditions.push(
      direction === "next"
        ? lt(notifications.id, decoded.id)
        : gt(notifications.id, decoded.id)
    );
  }

  const rows = await db
    .select()
    .from(notifications)
    .where(and(...conditions))
    .orderBy(desc(notifications.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  return okList(c, items, {
    nextCursor:
      hasMore && items.length > 0
        ? encodeCursor({ id: items[items.length - 1]!.id })
        : null,
    prevCursor:
      decoded && items.length > 0 ? encodeCursor({ id: items[0]!.id }) : null,
    limit,
  });
});

notificationsRoutes.patch("/notifications/:id/read", async (c) => {
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  await db
    .update(notifications)
    .set({ readAt: nowUtcIso() })
    .where(
      and(
        eq(notifications.id, c.req.param("id")),
        eq(notifications.userId, user.id)
      )
    );
  return ok(c, { read: true });
});
