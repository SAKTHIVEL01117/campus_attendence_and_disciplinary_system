import { Hono } from "hono";
import { and, asc, eq, gt, lt, or } from "drizzle-orm";
import {
  createCoreDb,
  departments,
  sections,
  subjects,
  timetableSlots,
  users,
} from "@campus/db";
import { CreateTimetableSlotInputSchema, uuidv7 } from "@campus/shared";
import { AppError, ok, parseJsonBody } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { requirePermission } from "../../middleware/permissions";
import type { AppEnv } from "../../types";
import { writeAuditLog } from "../audit/repo";

export const timetableRoutes = new Hono<AppEnv>();

timetableRoutes.use("/timetable*", requireAuth);

timetableRoutes.get("/timetable", async (c) => {
  const user = c.get("user");
  const sectionFilter = c.req.query("sectionId")?.trim();
  const db = createCoreDb(c.env.DB);

  const conditions = [];
  if (user.role === "campus_admin") {
    if (!user.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
    conditions.push(eq(departments.campusId, user.campusId));
  } else if (user.role === "hod") {
    if (!user.departmentId) throw new AppError(403, "FORBIDDEN", "No department scope.");
    conditions.push(eq(departments.id, user.departmentId));
  } else if (user.role === "staff") {
    conditions.push(eq(timetableSlots.staffUserId, user.id));
  } else if (user.role === "student" || user.role === "security") {
    throw new AppError(403, "FORBIDDEN", "Not allowed to view timetable.");
  }

  if (sectionFilter) {
    conditions.push(eq(timetableSlots.sectionId, sectionFilter));
  }

  const rows = await db
    .select({
      id: timetableSlots.id,
      sectionId: timetableSlots.sectionId,
      sectionName: sections.name,
      subjectId: timetableSlots.subjectId,
      subjectCode: subjects.code,
      subjectName: subjects.name,
      staffUserId: timetableSlots.staffUserId,
      staffName: users.name,
      departmentId: departments.id,
      departmentCode: departments.code,
      weekday: timetableSlots.weekday,
      startTime: timetableSlots.startTime,
      endTime: timetableSlots.endTime,
      validFrom: timetableSlots.validFrom,
      validTo: timetableSlots.validTo,
    })
    .from(timetableSlots)
    .innerJoin(sections, eq(timetableSlots.sectionId, sections.id))
    .innerJoin(departments, eq(sections.departmentId, departments.id))
    .innerJoin(subjects, eq(timetableSlots.subjectId, subjects.id))
    .innerJoin(users, eq(timetableSlots.staffUserId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(timetableSlots.weekday), asc(timetableSlots.startTime));

  return ok(c, rows);
});

timetableRoutes.post(
  "/timetable",
  requirePermission("manage_timetable"),
  async (c) => {
    const parsed = CreateTimetableSlotInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(
        422,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid timetable slot."
      );
    }

    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const [sec] = await db
      .select({
        id: sections.id,
        departmentId: sections.departmentId,
        campusId: departments.campusId,
      })
      .from(sections)
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(eq(sections.id, parsed.data.sectionId))
      .limit(1);

    if (!sec) throw new AppError(404, "NOT_FOUND", "Section not found.");
    if (scope === "campus" && sec.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Cannot manage timetable outside your campus.");
    }
    if (scope === "dept" && sec.departmentId !== actor.departmentId) {
      throw new AppError(403, "FORBIDDEN", "Cannot manage timetable outside your department.");
    }

    const [sub] = await db
      .select({ id: subjects.id, departmentId: subjects.departmentId })
      .from(subjects)
      .where(eq(subjects.id, parsed.data.subjectId))
      .limit(1);
    if (!sub || sub.departmentId !== sec.departmentId) {
      throw new AppError(409, "SUBJECT_DEPT_MISMATCH", "Subject does not belong to this section's department.");
    }

    const [conflict] = await db
      .select({ id: timetableSlots.id })
      .from(timetableSlots)
      .where(
        and(
          eq(timetableSlots.weekday, parsed.data.weekday),
          or(
            eq(timetableSlots.staffUserId, parsed.data.staffUserId),
            eq(timetableSlots.sectionId, parsed.data.sectionId)
          ),
          lt(timetableSlots.startTime, parsed.data.endTime),
          gt(timetableSlots.endTime, parsed.data.startTime)
        )
      )
      .limit(1);
    if (conflict) {
      throw new AppError(409, "SCHEDULE_CONFLICT", "Staff or section already has an overlapping class slot.");
    }

    const id = uuidv7();
    await db.insert(timetableSlots).values({
      id,
      sectionId: parsed.data.sectionId,
      subjectId: parsed.data.subjectId,
      staffUserId: parsed.data.staffUserId,
      weekday: parsed.data.weekday,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      validFrom: parsed.data.validFrom,
      validTo: parsed.data.validTo ?? null,
    });

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "timetable.slot_created",
      entity: "timetable_slots",
      entityId: id,
    });

    return ok(c, { id, ...parsed.data }, 201);
  }
);

timetableRoutes.delete(
  "/timetable/:id",
  requirePermission("manage_timetable"),
  async (c) => {
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);
    const slotId = c.req.param("id");

    const [slot] = await db
      .select({
        id: timetableSlots.id,
        departmentId: sections.departmentId,
        campusId: departments.campusId,
      })
      .from(timetableSlots)
      .innerJoin(sections, eq(timetableSlots.sectionId, sections.id))
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(eq(timetableSlots.id, slotId))
      .limit(1);

    if (!slot) throw new AppError(404, "NOT_FOUND", "Timetable slot not found.");
    if (scope === "campus" && slot.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Outside your campus scope.");
    }
    if (scope === "dept" && slot.departmentId !== actor.departmentId) {
      throw new AppError(403, "FORBIDDEN", "Outside your department scope.");
    }

    await db.delete(timetableSlots).where(eq(timetableSlots.id, slotId));
    await writeAuditLog(db, {
      actorId: actor.id,
      action: "timetable.slot_deleted",
      entity: "timetable_slots",
      entityId: slotId,
    });

    return ok(c, { deleted: true });
  }
);
