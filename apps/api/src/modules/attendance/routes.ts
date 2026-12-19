import { Hono } from "hono";
import { and, desc, eq, gt, inArray, lt } from "drizzle-orm";
import {
  attendance,
  attendanceCorrections,
  attendanceSummary,
  classSessions,
  createAttendanceDb,
  createCoreDb,
  departments,
  idCards,
  sections,
  settings,
  students,
  subjects,
  timetableSlots,
} from "@campus/db";
import {
  CreateCorrectionInputSchema,
  CursorQuerySchema,
  DecideCorrectionInputSchema,
  nowUtcIso,
  OpenSessionInputSchema,
  RecordScansInputSchema,
  SubmitSessionInputSchema,
  uuidv7,
} from "@campus/shared";
import { verifyHmacToken } from "../../lib/crypto";
import { getAttendanceD1 } from "../../lib/attendance-db";
import {
  AppError,
  decodeCursor,
  encodeCursor,
  ok,
  okList,
  parseJsonBody,
} from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { idempotencyMiddleware } from "../../middleware/idempotency";
import { requirePermission } from "../../middleware/permissions";
import type { AppEnv } from "../../types";
import { writeAuditLog } from "../audit/repo";

export const attendanceRoutes = new Hono<AppEnv>();

const scanRateBuckets = new Map<string, { count: number; resetAt: number }>();

function enforceScanRateLimit(userId: string) {
  const now = Date.now();
  const entry = scanRateBuckets.get(userId);
  if (!entry || entry.resetAt <= now) {
    scanRateBuckets.set(userId, { count: 1, resetAt: now + 60_000 });
    return;
  }
  entry.count += 1;
  if (entry.count > 120) {
    throw new AppError(429, "RATE_LIMITED", "Too many scan requests. Slow down.");
  }
}

attendanceRoutes.use("/sessions*", requireAuth, idempotencyMiddleware);
attendanceRoutes.use("/attendance*", requireAuth, idempotencyMiddleware);

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstDateAndWeekday(nowMs = Date.now()) {
  const ist = new Date(nowMs + IST_OFFSET_MS);
  const date = ist.toISOString().slice(0, 10);
  const jsDay = ist.getUTCDay();
  const weekday = jsDay === 0 ? 7 : jsDay;
  return { date, weekday };
}

function getAcademicYear(dateIso: string): string {
  const year = Number(dateIso.slice(0, 4));
  const month = Number(dateIso.slice(5, 7));
  const startYear = month >= 6 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

async function enqueueAttendanceSubmitted(
  queue: Queue | undefined,
  sessionId: string,
  academicYear: string
) {
  if (!queue) return;
  try {
    await queue.send({
      id: uuidv7(),
      type: "attendance.submitted",
      sessionId,
      academicYear,
    });
  } catch {
    // Best-effort in local/test without queue binding
  }
}

attendanceRoutes.get("/sessions/today", async (c) => {
  const user = c.get("user");
  if (user.role !== "staff" && user.role !== "hod") {
    throw new AppError(403, "FORBIDDEN", "Only staff and HODs have teaching sessions.");
  }

  const { date, weekday } = getIstDateAndWeekday();
  const coreDb = createCoreDb(c.env.DB);
  const attDb = createAttendanceDb(getAttendanceD1(c.env));

  const slots = await coreDb
    .select({
      slotId: timetableSlots.id,
      sectionId: timetableSlots.sectionId,
      sectionName: sections.name,
      subjectId: timetableSlots.subjectId,
      subjectCode: subjects.code,
      subjectName: subjects.name,
      startTime: timetableSlots.startTime,
      endTime: timetableSlots.endTime,
    })
    .from(timetableSlots)
    .innerJoin(sections, eq(timetableSlots.sectionId, sections.id))
    .innerJoin(subjects, eq(timetableSlots.subjectId, subjects.id))
    .where(
      and(
        eq(timetableSlots.staffUserId, user.id),
        eq(timetableSlots.weekday, weekday)
      )
    );

  const todaySessions = await attDb
    .select()
    .from(classSessions)
    .where(
      and(
        eq(classSessions.staffUserId, user.id),
        eq(classSessions.date, date)
      )
    );
  const bySlot = new Map(todaySessions.map((s) => [s.slotId, s]));

  const items = slots.map((slot) => {
    const sess = bySlot.get(slot.slotId);
    return {
      ...slot,
      date,
      sessionId: sess?.id ?? null,
      status: sess?.status ?? "not_started",
      submittedAt: sess?.submittedAt ?? null,
    };
  });

  return ok(c, items);
});

attendanceRoutes.get("/sessions/history", async (c) => {
  const user = c.get("user");
  if (
    user.role !== "staff" &&
    user.role !== "hod" &&
    user.role !== "campus_admin" &&
    user.role !== "super_admin"
  ) {
    throw new AppError(403, "FORBIDDEN", "Not allowed to view session history.");
  }

  const queryParsed = CursorQuerySchema.safeParse(c.req.query());
  if (!queryParsed.success) {
    throw new AppError(422, "VALIDATION_ERROR", "Invalid pagination query.");
  }
  const { cursor, direction, limit } = queryParsed.data;
  const decoded = decodeCursor(cursor);

  const attDb = createAttendanceDb(getAttendanceD1(c.env));
  const coreDb = createCoreDb(c.env.DB);
  const conditions = [];
  if (user.role === "staff") {
    conditions.push(eq(classSessions.staffUserId, user.id));
  } else if (user.role === "hod" || user.role === "campus_admin") {
    const scopedSections = await coreDb
      .select({ id: sections.id })
      .from(sections)
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(
        user.role === "hod"
          ? eq(sections.departmentId, user.departmentId ?? "")
          : eq(departments.campusId, user.campusId ?? "")
      );
    const allowedSecIds = scopedSections.map((s) => s.id);
    if (allowedSecIds.length === 0) {
      return okList(c, [], { nextCursor: null, prevCursor: null, limit });
    }
    conditions.push(inArray(classSessions.sectionId, allowedSecIds));
  }
  if (decoded) {
    conditions.push(
      direction === "next"
        ? lt(classSessions.id, decoded.id)
        : gt(classSessions.id, decoded.id)
    );
  }

  const rows = await attDb
    .select()
    .from(classSessions)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(classSessions.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const slice = rows.slice(0, limit);

  const sectionIds = Array.from(new Set(slice.map((r) => r.sectionId)));
  const subjectIds = Array.from(new Set(slice.map((r) => r.subjectId)));
  const secRows =
    sectionIds.length > 0
      ? await coreDb
          .select({ id: sections.id, name: sections.name })
          .from(sections)
          .where(inArray(sections.id, sectionIds))
      : [];
  const subRows =
    subjectIds.length > 0
      ? await coreDb
          .select({ id: subjects.id, code: subjects.code, name: subjects.name })
          .from(subjects)
          .where(inArray(subjects.id, subjectIds))
      : [];

  const secMap = new Map(secRows.map((s) => [s.id, s.name]));
  const subMap = new Map(subRows.map((s) => [s.id, s]));

  const items = slice.map((r) => ({
    ...r,
    sectionName: secMap.get(r.sectionId) ?? r.sectionId,
    subjectCode: subMap.get(r.subjectId)?.code ?? "",
    subjectName: subMap.get(r.subjectId)?.name ?? r.subjectId,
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

attendanceRoutes.post(
  "/sessions",
  requirePermission("mark_attendance"),
  async (c) => {
    const parsed = OpenSessionInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", "Invalid session request.");
    }

    const user = c.get("user");
    const coreDb = createCoreDb(c.env.DB);
    const attDb = createAttendanceDb(getAttendanceD1(c.env));

    const [slot] = await coreDb
      .select()
      .from(timetableSlots)
      .where(eq(timetableSlots.id, parsed.data.slotId))
      .limit(1);

    if (!slot) throw new AppError(404, "NOT_FOUND", "Timetable slot not found.");
    if (slot.staffUserId !== user.id) {
      throw new AppError(403, "FORBIDDEN", "You can only open your own class sessions.");
    }

    const date = parsed.data.date ?? getIstDateAndWeekday().date;
    const [existing] = await attDb
      .select()
      .from(classSessions)
      .where(
        and(eq(classSessions.slotId, slot.id), eq(classSessions.date, date))
      )
      .limit(1);

    if (existing) {
      return ok(c, existing, 200);
    }

    const id = uuidv7();
    const created = {
      id,
      slotId: slot.id,
      sectionId: slot.sectionId,
      subjectId: slot.subjectId,
      staffUserId: user.id,
      date,
      status: "open" as const,
      submittedAt: null,
    };

    await attDb.insert(classSessions).values(created);

    if (c.env.CLASS_SESSION) {
      try {
        const stub = c.env.CLASS_SESSION.get(
          c.env.CLASS_SESSION.idFromName(id)
        );
        await stub.fetch("https://do/init", {
          method: "POST",
          body: JSON.stringify({ sectionId: slot.sectionId }),
        });
      } catch {
        // Ignore if DO binding is unavailable in unit test
      }
    }

    return ok(c, created, 201);
  }
);

attendanceRoutes.get("/sessions/:id/roster", async (c) => {
  const user = c.get("user");
  const sessionId = c.req.param("id");
  const attDb = createAttendanceDb(getAttendanceD1(c.env));
  const coreDb = createCoreDb(c.env.DB);

  const [session] = await attDb
    .select()
    .from(classSessions)
    .where(eq(classSessions.id, sessionId))
    .limit(1);

  if (!session) throw new AppError(404, "NOT_FOUND", "Session not found.");
  if (session.staffUserId !== user.id && user.role !== "super_admin") {
    throw new AppError(403, "FORBIDDEN", "Only the session owner can download the roster.");
  }

  const roster = await coreDb
    .select({
      studentId: students.id,
      registerNo: students.registerNo,
      name: students.name,
      photoKey: students.photoKey,
      barcodeValue: idCards.barcodeValue,
      cardStatus: idCards.status,
    })
    .from(students)
    .leftJoin(
      idCards,
      and(
        eq(idCards.studentId, students.id),
        inArray(idCards.status, ["active", "held"])
      )
    )
    .where(
      and(
        eq(students.sectionId, session.sectionId),
        eq(students.status, "active")
      )
    );

  const marked = await attDb
    .select()
    .from(attendance)
    .where(eq(attendance.sessionId, sessionId));

  return ok(c, { session, roster, marked });
});

attendanceRoutes.post(
  "/sessions/:id/scans",
  requirePermission("mark_attendance"),
  async (c) => {
    const parsed = RecordScansInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(
        422,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid scan payload."
      );
    }

    const user = c.get("user");
    enforceScanRateLimit(user.id);
    const sessionId = c.req.param("id");
    const attD1 = getAttendanceD1(c.env);
    const attDb = createAttendanceDb(attD1);
    const coreDb = createCoreDb(c.env.DB);

    const [session] = await attDb
      .select()
      .from(classSessions)
      .where(eq(classSessions.id, sessionId))
      .limit(1);

    if (!session) throw new AppError(404, "NOT_FOUND", "Session not found.");
    if (session.staffUserId !== user.id) {
      throw new AppError(403, "FORBIDDEN", "Only the session owner can record scans.");
    }
    if (session.status !== "open") {
      throw new AppError(409, "SESSION_SUBMITTED", "This session has already been submitted.");
    }

    const [slot] = await coreDb
      .select({ startTime: timetableSlots.startTime })
      .from(timetableSlots)
      .where(eq(timetableSlots.id, session.slotId))
      .limit(1);
    const [lateSetting] = await coreDb
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, "late_after_minutes"))
      .limit(1);
    const lateMinutes = Number(lateSetting?.value ?? "10") || 10;

    const results: Array<{
      clientScanId: string;
      outcome:
        | "accepted"
        | "duplicate_sync"
        | "already_scanned"
        | "card_blocked"
        | "wrong_section"
        | "invalid";
      status?: string;
      studentId?: string;
      clockSkew?: boolean;
      message?: string;
    }> = [];

    for (const scan of parsed.data.scans) {
      const [existingScan] = await attDb
        .select({ studentId: attendance.studentId, status: attendance.status })
        .from(attendance)
        .where(eq(attendance.clientScanId, scan.clientScanId))
        .limit(1);

      if (existingScan) {
        results.push({
          clientScanId: scan.clientScanId,
          outcome: "duplicate_sync",
          studentId: existingScan.studentId,
          status: existingScan.status,
        });
        continue;
      }

      let resolvedStudentId = scan.studentId ?? null;
      let cardStatus: string | null = null;
      let studentSectionId: string | null = null;

      if (scan.method === "barcode" && scan.barcode) {
        const [cardRow] = await coreDb
          .select({
            studentId: students.id,
            sectionId: students.sectionId,
            cardStatus: idCards.status,
          })
          .from(idCards)
          .innerJoin(students, eq(idCards.studentId, students.id))
          .where(
            and(
              eq(idCards.barcodeValue, scan.barcode),
              eq(students.status, "active")
            )
          )
          .limit(1);
        if (!cardRow) {
          results.push({
            clientScanId: scan.clientScanId,
            outcome: "invalid",
            message: "Unknown barcode",
          });
          continue;
        }
        resolvedStudentId = cardRow.studentId;
        studentSectionId = cardRow.sectionId;
        cardStatus = cardRow.cardStatus;
      } else if (scan.method === "temp_pass" && scan.passToken) {
        if (!c.env.PASS_SIGNING_KEY) {
          throw new AppError(500, "CONFIG_ERROR", "Pass signing key missing.");
        }
        const payload = await verifyHmacToken<{
          sub: string;
          cardId: string;
          exp: number;
        }>(scan.passToken, c.env.PASS_SIGNING_KEY);
        if (!payload || payload.exp <= Date.now()) {
          results.push({
            clientScanId: scan.clientScanId,
            outcome: "invalid",
            message: "Expired or invalid pass",
          });
          continue;
        }
        const [stu] = await coreDb
          .select({
            studentId: students.id,
            sectionId: students.sectionId,
            cardStatus: idCards.status,
          })
          .from(idCards)
          .innerJoin(students, eq(idCards.studentId, students.id))
          .where(
            and(eq(idCards.id, payload.cardId), eq(students.status, "active"))
          )
          .limit(1);
        if (!stu) {
          results.push({
            clientScanId: scan.clientScanId,
            outcome: "invalid",
            message: "Card not found",
          });
          continue;
        }
        resolvedStudentId = stu.studentId;
        studentSectionId = stu.sectionId;
        cardStatus = stu.cardStatus;
      } else if (scan.method === "manual" && resolvedStudentId) {
        if (!scan.note || scan.note.trim().length < 3) {
          results.push({
            clientScanId: scan.clientScanId,
            outcome: "invalid",
            message: "Manual marking requires a reason",
          });
          continue;
        }
        const [stu] = await coreDb
          .select({ studentId: students.id, sectionId: students.sectionId })
          .from(students)
          .where(
            and(eq(students.id, resolvedStudentId), eq(students.status, "active"))
          )
          .limit(1);
        if (!stu) {
          results.push({
            clientScanId: scan.clientScanId,
            outcome: "invalid",
            message: "Student not found",
          });
          continue;
        }
        studentSectionId = stu.sectionId;
      }

      if (!resolvedStudentId || !studentSectionId) {
        results.push({
          clientScanId: scan.clientScanId,
          outcome: "invalid",
          message: "Missing student identifier",
        });
        continue;
      }

      if (cardStatus === "blocked" || cardStatus === "lost") {
        results.push({
          clientScanId: scan.clientScanId,
          outcome: "card_blocked",
          studentId: resolvedStudentId,
          message: `Card is ${cardStatus}`,
        });
        continue;
      }

      if (studentSectionId !== session.sectionId) {
        results.push({
          clientScanId: scan.clientScanId,
          outcome: "wrong_section",
          studentId: resolvedStudentId,
          message: "Student belongs to another section",
        });
        continue;
      }

      const serverNowMs = Date.now();
      const clientMs = scan.scannedAt ? new Date(scan.scannedAt).getTime() : serverNowMs;
      const clockSkew =
        Boolean(scan.scannedAt) && Math.abs(serverNowMs - clientMs) > 5 * 60 * 1000;
      const decisionMs = serverNowMs;
      const scannedAtIso = new Date(decisionMs).toISOString();

      let computedStatus = scan.status ?? "present";
      if (!scan.status && slot?.startTime) {
        const startIstMs =
          new Date(`${session.date}T${slot.startTime}:00.000Z`).getTime() -
          IST_OFFSET_MS;
        if (decisionMs - startIstMs > lateMinutes * 60 * 1000) {
          computedStatus = "late";
        }
      }

      if (c.env.CLASS_SESSION) {
        try {
          const stub = c.env.CLASS_SESSION.get(
            c.env.CLASS_SESSION.idFromName(sessionId)
          );
          const doRes = await stub.fetch("https://do/scan", {
            method: "POST",
            body: JSON.stringify({
              clientScanId: scan.clientScanId,
              studentId: resolvedStudentId,
              status: computedStatus,
            }),
          });
          if (doRes.status === 409) {
            const errBody = (await doRes.json()) as { code?: string };
            if (errBody.code === "SESSION_SUBMITTED") {
              throw new AppError(409, "SESSION_SUBMITTED", "Session has already been submitted.");
            }
          }
        } catch (err) {
          if (err instanceof AppError) throw err;
          // Fallback to D1 uniqueness if DO binding is unavailable
        }
      }

      const insertRes = await attD1
        .prepare(
          "INSERT OR IGNORE INTO attendance (session_id, student_id, status, method, client_scan_id, scanned_at, device_id, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)"
        )
        .bind(
          sessionId,
          resolvedStudentId,
          computedStatus,
          scan.method,
          scan.clientScanId,
          scannedAtIso,
          scan.deviceId ?? null,
          scan.note ?? null
        )
        .run();

      if ((insertRes.meta?.changes ?? 0) === 0) {
        results.push({
          clientScanId: scan.clientScanId,
          outcome: "already_scanned",
          studentId: resolvedStudentId,
          clockSkew,
        });
      } else {
        results.push({
          clientScanId: scan.clientScanId,
          outcome: "accepted",
          studentId: resolvedStudentId,
          status: computedStatus,
          clockSkew,
        });
      }
    }

    return ok(c, { sessionId, results });
  }
);

attendanceRoutes.post(
  "/sessions/:id/submit",
  requirePermission("mark_attendance"),
  async (c) => {
    const parsed = SubmitSessionInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", "Valid headcount is required.");
    }

    const user = c.get("user");
    enforceScanRateLimit(user.id);
    const sessionId = c.req.param("id");
    const attD1 = getAttendanceD1(c.env);
    const attDb = createAttendanceDb(attD1);
    const coreDb = createCoreDb(c.env.DB);

    const [session] = await attDb
      .select()
      .from(classSessions)
      .where(eq(classSessions.id, sessionId))
      .limit(1);

    if (!session) throw new AppError(404, "NOT_FOUND", "Session not found.");
    if (session.staffUserId !== user.id) {
      throw new AppError(403, "FORBIDDEN", "Only the session owner can submit.");
    }
    if (session.status !== "open") {
      throw new AppError(409, "SESSION_SUBMITTED", "Session is already submitted.");
    }

    const roster = await coreDb
      .select({ id: students.id })
      .from(students)
      .where(
        and(
          eq(students.sectionId, session.sectionId),
          eq(students.status, "active")
        )
      );

    const markedRows = await attDb
      .select({ studentId: attendance.studentId })
      .from(attendance)
      .where(eq(attendance.sessionId, sessionId));
    const markedSet = new Set(markedRows.map((m) => m.studentId));

    const now = nowUtcIso();
    const stmts: D1PreparedStatement[] = roster
      .filter((s) => !markedSet.has(s.id))
      .map((s) =>
        attD1.prepare(
          "INSERT OR IGNORE INTO attendance (session_id, student_id, status, method, scanned_at) VALUES (?1, ?2, 'absent', 'system', ?3)"
        ).bind(sessionId, s.id, now)
      );

    stmts.push(
      attD1.prepare(
        "UPDATE class_sessions SET status = 'submitted', submitted_at = ?1 WHERE id = ?2 AND status = 'open'"
      ).bind(now, sessionId)
    );

    const batchRes = await attD1.batch(stmts);
    if ((batchRes[batchRes.length - 1]?.meta?.changes ?? 0) === 0) {
      throw new AppError(409, "SESSION_SUBMITTED", "Session was already submitted.");
    }

    if (c.env.CLASS_SESSION) {
      try {
        const stub = c.env.CLASS_SESSION.get(
          c.env.CLASS_SESSION.idFromName(sessionId)
        );
        await stub.fetch("https://do/submit", { method: "POST" });
      } catch {
        // Ignore if DO binding is stubbed
      }
    }

    await writeAuditLog(coreDb, {
      actorId: user.id,
      action: "attendance.submitted",
      entity: "class_sessions",
      entityId: sessionId,
      reason: `Headcount ${parsed.data.headcount}, marked ${markedSet.size}/${roster.length}`,
    });

    await enqueueAttendanceSubmitted(
      c.env.EVENTS,
      sessionId,
      getAcademicYear(session.date)
    );

    return ok(c, {
      sessionId,
      status: "submitted",
      submittedAt: now,
      markedCount: markedSet.size,
      absentMarked: roster.length - markedSet.size,
      headcountMismatch: parsed.data.headcount !== markedSet.size,
    });
  }
);

attendanceRoutes.get("/attendance/corrections", async (c) => {
  const user = c.get("user");
  if (
    user.role !== "staff" &&
    user.role !== "hod" &&
    user.role !== "campus_admin" &&
    user.role !== "super_admin"
  ) {
    throw new AppError(403, "FORBIDDEN", "Not allowed to view corrections.");
  }

  const queryParsed = CursorQuerySchema.safeParse(c.req.query());
  if (!queryParsed.success) {
    throw new AppError(422, "VALIDATION_ERROR", "Invalid pagination query.");
  }
  const { cursor, direction, limit } = queryParsed.data;
  const decoded = decodeCursor(cursor);

  const attDb = createAttendanceDb(getAttendanceD1(c.env));
  const coreDb = createCoreDb(c.env.DB);

  let scopedSessionIds: string[] | null = null;
  if (user.role === "hod" || user.role === "campus_admin") {
    const scopedSections = await coreDb
      .select({ id: sections.id })
      .from(sections)
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(
        user.role === "hod"
          ? eq(sections.departmentId, user.departmentId ?? "")
          : eq(departments.campusId, user.campusId ?? "")
      );
    const secIds = scopedSections.map((s) => s.id);
    if (secIds.length === 0) {
      return okList(c, [], { nextCursor: null, prevCursor: null, limit });
    }
    const sessRows = await attDb
      .select({ id: classSessions.id })
      .from(classSessions)
      .where(inArray(classSessions.sectionId, secIds));
    scopedSessionIds = sessRows.map((s) => s.id);
    if (scopedSessionIds.length === 0) {
      return okList(c, [], { nextCursor: null, prevCursor: null, limit });
    }
  }

  const conditions = [];
  if (user.role === "staff") {
    conditions.push(eq(attendanceCorrections.requestedBy, user.id));
  } else if (scopedSessionIds) {
    conditions.push(inArray(attendanceCorrections.sessionId, scopedSessionIds));
  }
  if (decoded) {
    conditions.push(
      direction === "next"
        ? lt(attendanceCorrections.id, decoded.id)
        : gt(attendanceCorrections.id, decoded.id)
    );
  }

  const rows = await attDb
    .select()
    .from(attendanceCorrections)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(attendanceCorrections.id))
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

attendanceRoutes.post(
  "/attendance/corrections",
  requirePermission("mark_attendance"),
  async (c) => {
    const parsed = CreateCorrectionInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(
        422,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid correction request."
      );
    }

    const user = c.get("user");
    const attDb = createAttendanceDb(getAttendanceD1(c.env));
    const coreDb = createCoreDb(c.env.DB);

    const [session] = await attDb
      .select()
      .from(classSessions)
      .where(eq(classSessions.id, parsed.data.sessionId))
      .limit(1);

    if (!session) throw new AppError(404, "NOT_FOUND", "Session not found.");
    if (session.staffUserId !== user.id) {
      throw new AppError(403, "FORBIDDEN", "Only the session owner can request corrections.");
    }
    if (session.status !== "submitted") {
      throw new AppError(409, "SESSION_NOT_SUBMITTED", "Only submitted sessions need corrections.");
    }

    const id = uuidv7();
    const now = nowUtcIso();
    await attDb.insert(attendanceCorrections).values({
      id,
      sessionId: parsed.data.sessionId,
      studentId: parsed.data.studentId,
      requestedStatus: parsed.data.requestedStatus,
      reason: parsed.data.reason,
      requestedBy: user.id,
      requestedAt: now,
    });

    await writeAuditLog(coreDb, {
      actorId: user.id,
      action: "attendance.correction_requested",
      entity: "attendance_corrections",
      entityId: id,
      reason: parsed.data.reason,
    });

    return ok(c, { id, status: "pending" }, 201);
  }
);

attendanceRoutes.patch(
  "/attendance/corrections/:id",
  requirePermission("correct_attendance"),
  async (c) => {
    const parsed = DecideCorrectionInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(
        422,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid decision."
      );
    }

    const actor = c.get("user");
    const scope = c.get("scope");
    const correctionId = c.req.param("id");
    const attD1 = getAttendanceD1(c.env);
    const attDb = createAttendanceDb(attD1);
    const coreDb = createCoreDb(c.env.DB);

    const [corr] = await attDb
      .select()
      .from(attendanceCorrections)
      .where(eq(attendanceCorrections.id, correctionId))
      .limit(1);

    if (!corr) throw new AppError(404, "NOT_FOUND", "Correction not found.");
    if (corr.decision) {
      throw new AppError(409, "ALREADY_DECIDED", "Correction already decided.");
    }
    if (corr.requestedBy === actor.id && actor.role !== "super_admin") {
      throw new AppError(
        403,
        "CANNOT_APPROVE_OWN_CORRECTION",
        "You cannot decide a correction request you submitted."
      );
    }

    const [session] = await attDb
      .select()
      .from(classSessions)
      .where(eq(classSessions.id, corr.sessionId))
      .limit(1);
    if (!session) throw new AppError(404, "NOT_FOUND", "Session not found.");

    const [sec] = await coreDb
      .select({ departmentId: sections.departmentId, campusId: departments.campusId })
      .from(sections)
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(eq(sections.id, session.sectionId))
      .limit(1);
    if (!sec) throw new AppError(404, "NOT_FOUND", "Section not found.");

    if (scope === "campus" && sec.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Cannot decide corrections outside your campus.");
    }
    if (scope === "dept" && sec.departmentId !== actor.departmentId) {
      throw new AppError(403, "FORBIDDEN", "Cannot decide corrections outside your department.");
    }

    const now = nowUtcIso();
    const stmts: D1PreparedStatement[] = [
      attD1.prepare(
        "UPDATE attendance_corrections SET decision = ?1, decided_by = ?2, decided_at = ?3 WHERE id = ?4 AND decision IS NULL"
      ).bind(parsed.data.decision, actor.id, now, correctionId),
    ];

    if (parsed.data.decision === "approved") {
      stmts.push(
        attD1.prepare(
          "UPDATE attendance SET status = ?1, method = 'manual', note = ?2 WHERE session_id = ?3 AND student_id = ?4"
        ).bind(corr.requestedStatus, parsed.data.reason, corr.sessionId, corr.studentId)
      );
    }

    const batchRes = await attD1.batch(stmts);
    if ((batchRes[0]?.meta?.changes ?? 0) === 0) {
      throw new AppError(409, "ALREADY_DECIDED", "Correction already decided.");
    }

    await writeAuditLog(coreDb, {
      actorId: actor.id,
      action: `attendance.correction_${parsed.data.decision}`,
      entity: "attendance_corrections",
      entityId: correctionId,
      reason: parsed.data.reason,
    });

    if (parsed.data.decision === "approved") {
      await enqueueAttendanceSubmitted(
        c.env.EVENTS,
        corr.sessionId,
        getAcademicYear(session.date)
      );
    }

    return ok(c, { id: correctionId, decision: parsed.data.decision });
  }
);

attendanceRoutes.get("/attendance/me", async (c) => {
  const user = c.get("user");
  if (user.role !== "student") {
    throw new AppError(403, "FORBIDDEN", "Only students can view personal attendance.");
  }

  const coreDb = createCoreDb(c.env.DB);
  const [student] = await coreDb
    .select({ id: students.id })
    .from(students)
    .where(eq(students.userId, user.id))
    .limit(1);

  if (!student) throw new AppError(404, "NOT_FOUND", "Student profile not found.");

  const summary = await coreDb
    .select({
      subjectId: attendanceSummary.subjectId,
      subjectCode: subjects.code,
      subjectName: subjects.name,
      academicYear: attendanceSummary.academicYear,
      held: attendanceSummary.held,
      attended: attendanceSummary.attended,
    })
    .from(attendanceSummary)
    .innerJoin(subjects, eq(attendanceSummary.subjectId, subjects.id))
    .where(eq(attendanceSummary.studentId, student.id));

  const [thresholdRow] = await coreDb
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, "attendance_threshold_pct"))
    .limit(1);

  return ok(c, {
    thresholdPct: Number(thresholdRow?.value ?? "75") || 75,
    subjects: summary,
  });
});

attendanceRoutes.get("/attendance/department", async (c) => {
  const user = c.get("user");
  if (
    user.role !== "hod" &&
    user.role !== "campus_admin" &&
    user.role !== "super_admin"
  ) {
    throw new AppError(403, "FORBIDDEN", "Not allowed to view department attendance.");
  }

  const coreDb = createCoreDb(c.env.DB);
  const conditions = [];
  if (user.role === "hod") {
    if (!user.departmentId) throw new AppError(403, "FORBIDDEN", "No department scope.");
    conditions.push(eq(sections.departmentId, user.departmentId));
  } else if (user.role === "campus_admin") {
    if (!user.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
    conditions.push(eq(departments.campusId, user.campusId));
  }

  const rows = await coreDb
    .select({
      studentId: students.id,
      registerNo: students.registerNo,
      name: students.name,
      sectionName: sections.name,
      subjectCode: subjects.code,
      held: attendanceSummary.held,
      attended: attendanceSummary.attended,
    })
    .from(attendanceSummary)
    .innerJoin(students, eq(attendanceSummary.studentId, students.id))
    .innerJoin(sections, eq(students.sectionId, sections.id))
    .innerJoin(departments, eq(sections.departmentId, departments.id))
    .innerJoin(subjects, eq(attendanceSummary.subjectId, subjects.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .limit(100);

  const [thresholdRow] = await coreDb
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, "attendance_threshold_pct"))
    .limit(1);

  return ok(c, {
    thresholdPct: Number(thresholdRow?.value ?? "75") || 75,
    rows,
  });
});
