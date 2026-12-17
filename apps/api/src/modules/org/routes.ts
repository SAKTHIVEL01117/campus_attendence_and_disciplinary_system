import { Hono } from "hono";
import { eq, asc } from "drizzle-orm";
import {
  campuses,
  createCoreDb,
  departments,
  issueCategories,
  sections,
  settings,
  subjects,
} from "@campus/db";
import {
  CreateCampusInputSchema,
  CreateDepartmentInputSchema,
  CreateIssueCategoryInputSchema,
  CreateSectionInputSchema,
  CreateSubjectInputSchema,
  nowUtcIso,
  UpdateRulesInputSchema,
  uuidv7,
} from "@campus/shared";
import { AppError, ok, parseJsonBody } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { requirePermission } from "../../middleware/permissions";
import type { AppEnv } from "../../types";
import { writeAuditLog } from "../audit/repo";

export const orgRoutes = new Hono<AppEnv>();

orgRoutes.use("/org/*", requireAuth);

orgRoutes.get("/org/campuses", async (c) => {
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  const rows =
    user.campusId && user.role !== "super_admin" && user.role !== "management"
      ? await db.select().from(campuses).where(eq(campuses.id, user.campusId))
      : await db.select().from(campuses).orderBy(asc(campuses.code));
  return ok(c, rows);
});

orgRoutes.post(
  "/org/campuses",
  requirePermission("manage_campuses_departments"),
  async (c) => {
    const parsed = CreateCampusInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid campus.");
    }
    const user = c.get("user");
    const db = createCoreDb(c.env.DB);
    const id = uuidv7();
    try {
      await db.insert(campuses).values({ id, ...parsed.data });
    } catch {
      throw new AppError(409, "CONFLICT", "Campus code already exists.");
    }
    await writeAuditLog(db, {
      actorId: user.id,
      action: "org.campus_created",
      entity: "campuses",
      entityId: id,
    });
    return ok(c, { id, ...parsed.data }, 201);
  }
);

orgRoutes.get("/org/departments", async (c) => {
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  const rows =
    user.campusId && user.role !== "super_admin" && user.role !== "management"
      ? await db
          .select()
          .from(departments)
          .where(eq(departments.campusId, user.campusId))
      : await db.select().from(departments).orderBy(asc(departments.code));
  return ok(c, rows);
});

orgRoutes.post(
  "/org/departments",
  requirePermission("manage_campuses_departments"),
  async (c) => {
    const parsed = CreateDepartmentInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid department.");
    }
    const user = c.get("user");
    const db = createCoreDb(c.env.DB);
    const id = uuidv7();
    try {
      await db.insert(departments).values({ id, ...parsed.data });
    } catch {
      throw new AppError(409, "CONFLICT", "Department code already exists on this campus.");
    }
    await writeAuditLog(db, {
      actorId: user.id,
      action: "org.department_created",
      entity: "departments",
      entityId: id,
    });
    return ok(c, { id, ...parsed.data }, 201);
  }
);

orgRoutes.get("/org/sections", async (c) => {
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  const rows = await db
    .select({
      id: sections.id,
      departmentId: sections.departmentId,
      batchYear: sections.batchYear,
      name: sections.name,
      departmentCode: departments.code,
      campusId: departments.campusId,
    })
    .from(sections)
    .innerJoin(departments, eq(sections.departmentId, departments.id))
    .where(
      user.role === "super_admin" || user.role === "management"
        ? undefined
        : user.departmentId
          ? eq(sections.departmentId, user.departmentId)
          : user.campusId
            ? eq(departments.campusId, user.campusId)
            : undefined
    );
  return ok(c, rows);
});

orgRoutes.post(
  "/org/sections",
  requirePermission("manage_timetable"),
  async (c) => {
    const parsed = CreateSectionInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid section.");
    }
    const user = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const [dept] = await db
      .select()
      .from(departments)
      .where(eq(departments.id, parsed.data.departmentId))
      .limit(1);
    if (!dept) throw new AppError(404, "NOT_FOUND", "Department not found.");
    if (scope === "campus" && dept.campusId !== user.campusId) {
      throw new AppError(403, "FORBIDDEN", "Cannot manage sections outside your campus.");
    }
    if (scope === "dept" && dept.id !== user.departmentId) {
      throw new AppError(403, "FORBIDDEN", "Cannot manage sections outside your department.");
    }

    const id = uuidv7();
    try {
      await db.insert(sections).values({ id, ...parsed.data });
    } catch {
      throw new AppError(409, "CONFLICT", "Section already exists.");
    }
    await writeAuditLog(db, {
      actorId: user.id,
      action: "org.section_created",
      entity: "sections",
      entityId: id,
    });
    return ok(c, { id, ...parsed.data }, 201);
  }
);

orgRoutes.get("/org/subjects", async (c) => {
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  const rows = await db
    .select({
      id: subjects.id,
      departmentId: subjects.departmentId,
      code: subjects.code,
      name: subjects.name,
      campusId: departments.campusId,
    })
    .from(subjects)
    .innerJoin(departments, eq(subjects.departmentId, departments.id))
    .where(
      user.role === "super_admin" || user.role === "management"
        ? undefined
        : user.campusId
          ? eq(departments.campusId, user.campusId)
          : undefined
    );
  return ok(c, rows);
});

orgRoutes.post(
  "/org/subjects",
  requirePermission("manage_timetable"),
  async (c) => {
    const parsed = CreateSubjectInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid subject.");
    }
    const user = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);
    const [dept] = await db
      .select()
      .from(departments)
      .where(eq(departments.id, parsed.data.departmentId))
      .limit(1);
    if (!dept) throw new AppError(404, "NOT_FOUND", "Department not found.");
    if (scope === "campus" && dept.campusId !== user.campusId) {
      throw new AppError(403, "FORBIDDEN", "Outside your campus scope.");
    }
    if (scope === "dept" && dept.id !== user.departmentId) {
      throw new AppError(403, "FORBIDDEN", "Outside your department scope.");
    }
    const id = uuidv7();
    try {
      await db.insert(subjects).values({ id, ...parsed.data });
    } catch {
      throw new AppError(409, "CONFLICT", "Subject code already exists.");
    }
    await writeAuditLog(db, {
      actorId: user.id,
      action: "org.subject_created",
      entity: "subjects",
      entityId: id,
    });
    return ok(c, { id, ...parsed.data }, 201);
  }
);

orgRoutes.get("/org/rules", async (c) => {
  const db = createCoreDb(c.env.DB);
  const rows = await db.select().from(settings);
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return ok(c, map);
});

orgRoutes.patch(
  "/org/rules",
  requirePermission("change_rules"),
  async (c) => {
    const parsed = UpdateRulesInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid rules.");
    }
    const user = c.get("user");
    const db = createCoreDb(c.env.DB);
    const now = nowUtcIso();
    const entries = Object.entries(parsed.data.settings);
    if (entries.length > 0) {
      const stmts = entries.map(([key, value]) =>
        db
          .insert(settings)
          .values({ key, value, updatedBy: user.id, updatedAt: now })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value, updatedBy: user.id, updatedAt: now },
          })
      );
      await db.batch(stmts as [(typeof stmts)[0], ...(typeof stmts)[0][]]);
    }
    await writeAuditLog(db, {
      actorId: user.id,
      action: "rules.updated",
      entity: "settings",
      reason: parsed.data.reason,
    });
    return ok(c, { updated: true });
  }
);

orgRoutes.get("/org/categories", async (c) => {
  const db = createCoreDb(c.env.DB);
  const rows = await db.select().from(issueCategories).orderBy(asc(issueCategories.name));
  return ok(c, rows);
});

orgRoutes.post(
  "/org/categories",
  requirePermission("change_rules"),
  async (c) => {
    const parsed = CreateIssueCategoryInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid category.");
    }
    const user = c.get("user");
    const db = createCoreDb(c.env.DB);
    const id = uuidv7();
    try {
      await db.insert(issueCategories).values({
        id,
        name: parsed.data.name,
        severity: parsed.data.severity,
      });
    } catch {
      throw new AppError(409, "CONFLICT", "Category name already exists.");
    }
    await writeAuditLog(db, {
      actorId: user.id,
      action: "rules.category_created",
      entity: "issue_categories",
      entityId: id,
      reason: parsed.data.reason,
    });
    return ok(c, { id, name: parsed.data.name, severity: parsed.data.severity }, 201);
  }
);
