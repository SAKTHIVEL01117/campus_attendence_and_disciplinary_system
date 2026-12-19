import { Hono } from "hono";
import { and, desc, eq, gt, inArray, lt, or, like } from "drizzle-orm";
import {
  createCoreDb,
  departments,
  idCards,
  sections,
  students,
  userRoles,
  users,
} from "@campus/db";
import {
  CreateStudentInputSchema,
  CursorQuerySchema,
  ImportStudentsInputSchema,
  nowUtcIso,
  uuidv7,
} from "@campus/shared";
import { hashPassword } from "../../lib/crypto";
import { getStorageAdapter, StorageError } from "@campus/storage";
import { AppError, decodeCursor, encodeCursor, ok, okList, parseJsonBody } from "../../lib/errors";
import { parseValidatedImageUpload } from "../../lib/media";
import { requireAuth } from "../../middleware/auth";
import { requirePermission } from "../../middleware/permissions";
import type { AppEnv } from "../../types";
import { writeAuditLog } from "../audit/repo";

export const studentsRoutes = new Hono<AppEnv>();

studentsRoutes.use("/students*", requireAuth);

studentsRoutes.get("/students", async (c) => {
  const user = c.get("user");
  if (
    user.role !== "super_admin" &&
    user.role !== "campus_admin" &&
    user.role !== "hod" &&
    user.role !== "staff"
  ) {
    throw new AppError(403, "FORBIDDEN", "Not allowed to list students.");
  }

  const queryParsed = CursorQuerySchema.safeParse(c.req.query());
  if (!queryParsed.success) {
    throw new AppError(422, "VALIDATION_ERROR", "Invalid pagination query.");
  }
  const { cursor, direction, limit } = queryParsed.data;
  const search = c.req.query("q")?.trim();
  const departmentId = c.req.query("departmentId")?.trim();
  const decoded = decodeCursor(cursor);

  const db = createCoreDb(c.env.DB);
  const conditions = [];

  if (user.role === "campus_admin" || user.role === "staff") {
    if (!user.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
    conditions.push(eq(departments.campusId, user.campusId));
  } else if (user.role === "hod") {
    if (!user.departmentId) throw new AppError(403, "FORBIDDEN", "No department scope.");
    conditions.push(eq(departments.id, user.departmentId));
  }

  if (departmentId) {
    conditions.push(eq(departments.id, departmentId));
  }
  if (search) {
    conditions.push(
      or(
        like(students.registerNo, `%${search}%`),
        like(students.name, `%${search}%`)
      )
    );
  }
  if (decoded) {
    conditions.push(
      direction === "next"
        ? lt(students.id, decoded.id)
        : gt(students.id, decoded.id)
    );
  }

  const rows = await db
    .select({
      id: students.id,
      registerNo: students.registerNo,
      name: students.name,
      status: students.status,
      sectionId: sections.id,
      sectionName: sections.name,
      batchYear: sections.batchYear,
      departmentId: departments.id,
      departmentCode: departments.code,
      campusId: departments.campusId,
    })
    .from(students)
    .innerJoin(sections, eq(students.sectionId, sections.id))
    .innerJoin(departments, eq(sections.departmentId, departments.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(students.id))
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

studentsRoutes.get("/students/lookup", async (c) => {
  const user = c.get("user");
  if (
    user.role !== "super_admin" &&
    user.role !== "campus_admin" &&
    user.role !== "hod" &&
    user.role !== "staff" &&
    user.role !== "security"
  ) {
    throw new AppError(403, "FORBIDDEN", "Not allowed to lookup cards.");
  }

  const barcode = c.req.query("barcode")?.trim();
  if (!barcode) {
    throw new AppError(422, "VALIDATION_ERROR", "barcode query parameter is required.");
  }

  const db = createCoreDb(c.env.DB);
  const conditions = [eq(idCards.barcodeValue, barcode)];
  if (user.role !== "super_admin") {
    if (!user.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
    conditions.push(eq(departments.campusId, user.campusId));
  }

  const [row] = await db
    .select({
      studentId: students.id,
      registerNo: students.registerNo,
      name: students.name,
      photoKey: students.photoKey,
      sectionName: sections.name,
      departmentCode: departments.code,
      cardId: idCards.id,
      cardStatus: idCards.status,
    })
    .from(idCards)
    .innerJoin(students, eq(idCards.studentId, students.id))
    .innerJoin(sections, eq(students.sectionId, sections.id))
    .innerJoin(departments, eq(sections.departmentId, departments.id))
    .where(and(...conditions))
    .limit(1);

  if (!row) {
    throw new AppError(404, "CARD_NOT_FOUND", "No matching card found in your campus.");
  }

  if (user.role === "security") {
    return ok(c, {
      studentId: row.studentId,
      name: row.name,
      photoKey: row.photoKey,
      cardStatus: row.cardStatus,
      valid: row.cardStatus === "active",
    });
  }

  return ok(c, row);
});

studentsRoutes.post(
  "/students",
  requirePermission("manage_students_cards"),
  async (c) => {
    const parsed = CreateStudentInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid student.");
    }
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const [sec] = await db
      .select({ id: sections.id, campusId: departments.campusId })
      .from(sections)
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(eq(sections.id, parsed.data.sectionId))
      .limit(1);

    if (!sec) throw new AppError(404, "NOT_FOUND", "Section not found.");
    if (scope === "campus" && sec.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Cannot add student outside your campus.");
    }

    const userId = uuidv7();
    const studentId = uuidv7();
    const roleId = uuidv7();
    const passwordHash = await hashPassword(
      parsed.data.initialPassword ?? parsed.data.registerNo
    );
    const now = nowUtcIso();

    try {
      await db.batch([
        db.insert(users).values({
          id: userId,
          loginId: parsed.data.registerNo,
          name: parsed.data.name,
          passwordHash,
          mustChangePassword: 1,
          status: "active",
          createdAt: now,
        }),
        db.insert(userRoles).values({
          id: roleId,
          userId,
          role: "student",
          campusId: sec.campusId,
          departmentId: null,
        }),
        db.insert(students).values({
          id: studentId,
          userId,
          registerNo: parsed.data.registerNo,
          name: parsed.data.name,
          sectionId: parsed.data.sectionId,
          parentPhone: parsed.data.parentPhone ?? null,
          status: "active",
        }),
      ]);
    } catch {
      throw new AppError(409, "CONFLICT", "Register number already exists.");
    }

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "students.created",
      entity: "students",
      entityId: studentId,
    });

    return ok(c, { id: studentId, registerNo: parsed.data.registerNo, name: parsed.data.name }, 201);
  }
);

export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

studentsRoutes.post(
  "/students/import",
  requirePermission("manage_students_cards"),
  async (c) => {
    const parsed = ImportStudentsInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", "CSV content is required.");
    }

    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const lines = parsed.data.csv
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      throw new AppError(422, "VALIDATION_ERROR", "CSV must include header and at least one row.");
    }

    const header = parseCsvLine(lines[0]!).map((h) => h.toLowerCase());
    const expected = ["register_no", "name", "department_code", "batch_year", "section_name"];
    for (const col of expected) {
      if (!header.includes(col)) {
        throw new AppError(422, "VALIDATION_ERROR", `Missing required CSV column: ${col}`);
      }
    }

    const idx = {
      reg: header.indexOf("register_no"),
      name: header.indexOf("name"),
      dept: header.indexOf("department_code"),
      year: header.indexOf("batch_year"),
      sec: header.indexOf("section_name"),
      phone: header.indexOf("parent_phone"),
    };

    const allSections = await db
      .select({
        id: sections.id,
        name: sections.name,
        batchYear: sections.batchYear,
        deptCode: departments.code,
        campusId: departments.campusId,
      })
      .from(sections)
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(
        scope === "campus" && actor.campusId
          ? eq(departments.campusId, actor.campusId)
          : undefined
      );

    let imported = 0;
    let skippedDuplicates = 0;
    const errors: Array<{ row: number; message: string }> = [];
    const now = nowUtcIso();

    const parsedRows: Array<{
      rowNum: number;
      registerNo: string;
      name: string;
      sec: (typeof allSections)[number];
      parentPhone: string | null;
    }> = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]!);
      const registerNo = cols[idx.reg] ?? "";
      const name = cols[idx.name] ?? "";
      const deptCode = (cols[idx.dept] ?? "").toUpperCase();
      const batchYear = Number(cols[idx.year] ?? "");
      const sectionName = cols[idx.sec] ?? "";
      const parentPhone = idx.phone >= 0 ? (cols[idx.phone] ?? null) : null;

      if (!registerNo || !name || !deptCode || !Number.isInteger(batchYear) || !sectionName) {
        errors.push({ row: i + 1, message: "Missing or invalid required fields." });
        continue;
      }

      const sec = allSections.find(
        (s) =>
          s.deptCode === deptCode &&
          s.batchYear === batchYear &&
          s.name.toLowerCase() === sectionName.toLowerCase()
      );
      if (!sec) {
        errors.push({
          row: i + 1,
          message: `Section not found in your scope: ${deptCode} ${batchYear} ${sectionName}`,
        });
        continue;
      }

      parsedRows.push({ rowNum: i + 1, registerNo, name, sec, parentPhone });
    }

    const existingSet = new Set<string>();
    const regNos = parsedRows.map((r) => r.registerNo);
    for (let i = 0; i < regNos.length; i += 50) {
      const chunk = regNos.slice(i, i + 50);
      if (chunk.length === 0) continue;
      const existingRows = await db
        .select({ registerNo: students.registerNo })
        .from(students)
        .where(inArray(students.registerNo, chunk));
      for (const r of existingRows) existingSet.add(r.registerNo);
    }

    const batchStmts: Parameters<typeof db.batch>[0][number][] = [];
    for (const r of parsedRows) {
      if (existingSet.has(r.registerNo)) {
        skippedDuplicates++;
        continue;
      }
      existingSet.add(r.registerNo);

      const userId = uuidv7();
      const studentId = uuidv7();
      const roleId = uuidv7();
      const passwordHash = await hashPassword(r.registerNo);

      batchStmts.push(
        db.insert(users).values({
          id: userId,
          loginId: r.registerNo,
          name: r.name,
          passwordHash,
          mustChangePassword: 1,
          status: "active",
          createdAt: now,
        }),
        db.insert(userRoles).values({
          id: roleId,
          userId,
          role: "student",
          campusId: r.sec.campusId,
          departmentId: null,
        }),
        db.insert(students).values({
          id: studentId,
          userId,
          registerNo: r.registerNo,
          name: r.name,
          sectionId: r.sec.id,
          parentPhone: r.parentPhone,
          status: "active",
        })
      );
      imported++;
    }

    for (let i = 0; i < batchStmts.length; i += 30) {
      await db.batch(
        batchStmts.slice(i, i + 30) as [
          (typeof batchStmts)[0],
          ...(typeof batchStmts)[0][],
        ]
      );
    }

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "students.imported",
      entity: "students",
      reason: `Imported ${imported}, skipped ${skippedDuplicates}, errors ${errors.length}`,
    });

    return ok(c, { imported, skippedDuplicates, errors });
  }
);

studentsRoutes.get("/students/:id/photo", async (c) => {
  const user = c.get("user");
  if (user.role === "management") {
    throw new AppError(403, "FORBIDDEN", "Not allowed to view student photos.");
  }
  const db = createCoreDb(c.env.DB);
  const [row] = await db
    .select({
      photoKey: students.photoKey,
      userId: students.userId,
      departmentId: sections.departmentId,
      campusId: departments.campusId,
    })
    .from(students)
    .innerJoin(sections, eq(students.sectionId, sections.id))
    .innerJoin(departments, eq(sections.departmentId, departments.id))
    .where(eq(students.id, c.req.param("id")))
    .limit(1);

  if (!row) throw new AppError(404, "NOT_FOUND", "Student not found.");

  const allowed =
    user.role === "super_admin" ||
    ((user.role === "campus_admin" ||
      user.role === "staff" ||
      user.role === "security") &&
      row.campusId === user.campusId) ||
    (user.role === "hod" && row.departmentId === user.departmentId) ||
    (user.role === "student" && row.userId === user.id);

  if (!allowed) {
    throw new AppError(403, "FORBIDDEN", "Cannot view photo outside your scope.");
  }
  if (!row.photoKey) {
    throw new AppError(404, "PHOTO_NOT_FOUND", "Student photo not uploaded.");
  }

  const storage = getStorageAdapter(c.env);
  const obj = await storage.download(row.photoKey);
  if (!obj) {
    throw new AppError(404, "FILE_MISSING", "Photo not found in storage.");
  }
  await writeAuditLog(db, {
    actorId: user.id,
    action: "students.photo_viewed",
    entity: "students",
    entityId: c.req.param("id"),
  });
  const contentType = row.photoKey.endsWith(".png") ? "image/png" : "image/jpeg";
  return new Response(obj.body, {
    headers: {
      "content-type": contentType,
      "cache-control": "no-store",
    },
  });
});

studentsRoutes.post(
  "/students/:id/photo",
  requirePermission("manage_students_cards"),
  async (c) => {
    const actor = c.get("user");
    const scope = c.get("scope");
    const studentId = c.req.param("id");
    const db = createCoreDb(c.env.DB);

    const [row] = await db
      .select({
        id: students.id,
        photoKey: students.photoKey,
        campusId: departments.campusId,
      })
      .from(students)
      .innerJoin(sections, eq(students.sectionId, sections.id))
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(eq(students.id, studentId))
      .limit(1);

    if (!row) throw new AppError(404, "NOT_FOUND", "Student not found.");
    if (scope === "campus" && row.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Cannot upload photo outside your campus.");
    }

    const formData = await c.req.formData();
    const { bytes, mime, ext, sha256 } = await parseValidatedImageUpload(formData);
    const photoKey = `students/${uuidv7()}.${ext}`;
    const storage = getStorageAdapter(c.env);

    try {
      await storage.upload(photoKey, bytes, { contentType: mime, sha256 });
    } catch (err) {
      if (err instanceof StorageError) {
        throw new AppError(502, err.code, err.message);
      }
      throw err;
    }

    if (row.photoKey) {
      await storage.delete(row.photoKey).catch(() => {});
    }

    await db.update(students).set({ photoKey }).where(eq(students.id, studentId));

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "students.photo_uploaded",
      entity: "students",
      entityId: studentId,
    });

    return ok(c, { studentId, photoKey, sha256 }, 201);
  }
);
