import { Hono } from "hono";
import { and, desc, eq, gt, lt, or, like } from "drizzle-orm";
import { createCoreDb, sessions, userRoles, users } from "@campus/db";
import {
  CreateUserInputSchema,
  CursorQuerySchema,
  nowUtcIso,
  UpdateUserStatusInputSchema,
  uuidv7,
} from "@campus/shared";
import { hashPassword } from "../../lib/crypto";
import { AppError, decodeCursor, encodeCursor, ok, okList, parseJsonBody } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { requirePermission } from "../../middleware/permissions";
import type { AppEnv } from "../../types";
import { writeAuditLog } from "../audit/repo";

export const usersRoutes = new Hono<AppEnv>();

usersRoutes.use("/users*", requireAuth);

usersRoutes.get("/users", requirePermission("manage_users"), async (c) => {
  const queryParsed = CursorQuerySchema.safeParse(c.req.query());
  if (!queryParsed.success) {
    throw new AppError(422, "VALIDATION_ERROR", "Invalid pagination query.");
  }
  const { cursor, direction, limit } = queryParsed.data;
  const search = c.req.query("q")?.trim();
  const roleFilter = c.req.query("role")?.trim();

  const user = c.get("user");
  const scope = c.get("scope");
  const db = createCoreDb(c.env.DB);
  const decoded = decodeCursor(cursor);

  const conditions = [];
  if (scope === "campus") {
    if (!user.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
    conditions.push(eq(userRoles.campusId, user.campusId));
  }
  if (roleFilter) {
    conditions.push(eq(userRoles.role, roleFilter));
  }
  if (search) {
    conditions.push(
      or(like(users.loginId, `%${search}%`), like(users.name, `%${search}%`))
    );
  }
  if (decoded) {
    conditions.push(
      direction === "next" ? lt(users.id, decoded.id) : gt(users.id, decoded.id)
    );
  }

  const rows = await db
    .select({
      id: users.id,
      loginId: users.loginId,
      name: users.name,
      email: users.email,
      status: users.status,
      hasTotp: users.totpSecretEnc,
      role: userRoles.role,
      campusId: userRoles.campusId,
      departmentId: userRoles.departmentId,
      createdAt: users.createdAt,
    })
    .from(users)
    .innerJoin(userRoles, eq(users.id, userRoles.userId))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(users.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map((r) => ({
    id: r.id,
    loginId: r.loginId,
    name: r.name,
    email: r.email,
    status: r.status,
    hasTotp: Boolean(r.hasTotp),
    role: r.role,
    campusId: r.campusId,
    departmentId: r.departmentId,
    createdAt: r.createdAt,
  }));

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

usersRoutes.post("/users", requirePermission("manage_users"), async (c) => {
  const parsed = CreateUserInputSchema.safeParse(await parseJsonBody(c));
  if (!parsed.success) {
    throw new AppError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid user.");
  }

  const actor = c.get("user");
  const scope = c.get("scope");
  const data = parsed.data;

  if (
    scope === "campus" &&
    (data.role === "super_admin" ||
      data.role === "management" ||
      data.role === "campus_admin")
  ) {
    throw new AppError(403, "FORBIDDEN", "Campus admins cannot create admin accounts.");
  }

  const targetCampusId =
    scope === "campus" ? actor.campusId : (data.campusId ?? null);

  if (scope === "campus" && data.campusId && data.campusId !== actor.campusId) {
    throw new AppError(403, "FORBIDDEN", "Cannot create user in another campus.");
  }

  const db = createCoreDb(c.env.DB);
  const id = uuidv7();
  const roleId = uuidv7();
  const passwordHash = await hashPassword(data.password);
  const now = nowUtcIso();

  try {
    await db.batch([
      db.insert(users).values({
        id,
        loginId: data.loginId,
        email: data.email || null,
        name: data.name,
        passwordHash,
        mustChangePassword: 1,
        status: "active",
        createdAt: now,
      }),
      db.insert(userRoles).values({
        id: roleId,
        userId: id,
        role: data.role,
        campusId: targetCampusId,
        departmentId: data.departmentId ?? null,
      }),
    ]);
  } catch {
    throw new AppError(409, "CONFLICT", "Login ID already exists.");
  }

  await writeAuditLog(db, {
    actorId: actor.id,
    action: "users.created",
    entity: "users",
    entityId: id,
  });

  return ok(c, { id, loginId: data.loginId, name: data.name, role: data.role }, 201);
});

usersRoutes.patch(
  "/users/:id/status",
  requirePermission("manage_users"),
  async (c) => {
    const parsed = UpdateUserStatusInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", "Invalid status.");
    }
    const targetId = c.req.param("id");
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const [targetRole] = await db
      .select()
      .from(userRoles)
      .where(eq(userRoles.userId, targetId))
      .limit(1);
    if (!targetRole) throw new AppError(404, "NOT_FOUND", "User not found.");
    if (scope === "campus" && targetRole.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Cannot modify user outside your campus.");
    }

    const now = nowUtcIso();
    await db
      .update(users)
      .set({ status: parsed.data.status })
      .where(eq(users.id, targetId));

    if (parsed.data.status === "disabled") {
      await db
        .update(sessions)
        .set({ revokedAt: now })
        .where(eq(sessions.userId, targetId));
    }

    await writeAuditLog(db, {
      actorId: actor.id,
      action: `users.status_${parsed.data.status}`,
      entity: "users",
      entityId: targetId,
      reason: parsed.data.reason ?? null,
    });

    return ok(c, { id: targetId, status: parsed.data.status });
  }
);

usersRoutes.post(
  "/users/:id/revoke-sessions",
  requirePermission("manage_users"),
  async (c) => {
    const targetId = c.req.param("id");
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const [targetRole] = await db
      .select()
      .from(userRoles)
      .where(eq(userRoles.userId, targetId))
      .limit(1);
    if (!targetRole) throw new AppError(404, "NOT_FOUND", "User not found.");
    if (scope === "campus" && targetRole.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Outside your campus scope.");
    }

    await db
      .update(sessions)
      .set({ revokedAt: nowUtcIso() })
      .where(eq(sessions.userId, targetId));

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "users.sessions_revoked",
      entity: "users",
      entityId: targetId,
    });

    return ok(c, { id: targetId, revoked: true });
  }
);
