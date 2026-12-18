import { Hono } from "hono";
import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import { auditLog, createCoreDb, users } from "@campus/db";
import { CursorQuerySchema } from "@campus/shared";
import { AppError, decodeCursor, encodeCursor, okList } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { requirePermission } from "../../middleware/permissions";
import type { AppEnv } from "../../types";
import { writeAuditLog } from "./repo";

export const auditRoutes = new Hono<AppEnv>();

auditRoutes.use("/audit*", requireAuth);

auditRoutes.get("/audit", requirePermission("view_audit_log"), async (c) => {
  const queryParsed = CursorQuerySchema.safeParse(c.req.query());
  if (!queryParsed.success) {
    throw new AppError(422, "VALIDATION_ERROR", "Invalid pagination query.");
  }
  const { cursor, direction, limit } = queryParsed.data;
  const actionFilter = c.req.query("action")?.trim();
  const decoded = decodeCursor(cursor);

  const actor = c.get("user");
  const scope = c.get("scope");
  const db = createCoreDb(c.env.DB);

  const conditions = [];
  if (scope === "campus") {
    if (!actor.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
    conditions.push(
      sql`EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = audit_log.actor_id AND ur.campus_id = ${actor.campusId})`
    );
  }
  if (actionFilter) {
    conditions.push(eq(auditLog.action, actionFilter));
  }
  if (decoded) {
    conditions.push(
      direction === "next"
        ? lt(auditLog.id, decoded.id)
        : gt(auditLog.id, decoded.id)
    );
  }

  const rows = await db
    .select({
      id: auditLog.id,
      actorId: auditLog.actorId,
      actorLoginId: users.loginId,
      action: auditLog.action,
      entity: auditLog.entity,
      entityId: auditLog.entityId,
      reason: auditLog.reason,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(users, eq(auditLog.actorId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLog.id))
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

function sanitizeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

auditRoutes.get(
  "/audit/export",
  requirePermission("view_audit_log"),
  async (c) => {
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const rows = await db
      .select({
        id: auditLog.id,
        actorId: auditLog.actorId,
        action: auditLog.action,
        entity: auditLog.entity,
        entityId: auditLog.entityId,
        reason: auditLog.reason,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .where(
        scope === "campus" && actor.campusId
          ? sql`EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = audit_log.actor_id AND ur.campus_id = ${actor.campusId})`
          : undefined
      )
      .orderBy(desc(auditLog.id))
      .limit(1000);

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "audit.exported",
      entity: "audit_log",
      reason: `rows=${rows.length}`,
    });

    const csvLines = [
      "id,actor_id,action,entity,entity_id,reason,created_at",
      ...rows.map((r) =>
        [
          sanitizeCsvCell(r.id),
          sanitizeCsvCell(r.actorId),
          sanitizeCsvCell(r.action),
          sanitizeCsvCell(r.entity),
          sanitizeCsvCell(r.entityId ?? ""),
          sanitizeCsvCell(r.reason ?? ""),
          sanitizeCsvCell(r.createdAt),
        ].join(",")
      ),
    ];

    return new Response(csvLines.join("\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="audit-export.csv"',
      },
    });
  }
);
