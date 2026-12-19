import { and, asc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import {
  attendance,
  attendanceSummary,
  auditLog,
  cardCustody,
  classSessions,
  createAttendanceDb,
  createCoreDb,
  departments,
  idCards,
  notifications,
  processedEvents,
  sections,
  students,
  userRoles,
} from "@campus/db";
import { isAttendedStatus, nowUtcIso, uuidv7 } from "@campus/shared";
import { getStorageAdapter, type B2Env } from "@campus/storage";

export interface JobsEnv extends B2Env {
  DB: D1Database;
  ATT_2026: D1Database;
}

export function getAttendanceD1(
  env: JobsEnv,
  academicYear = "2026-27"
): D1Database {
  const map: Record<string, D1Database | undefined> = {
    "2026-27": env.ATT_2026,
  };
  return map[academicYear] ?? env.ATT_2026;
}

export interface QueueEventPayload {
  id: string;
  type: string;
  issueId?: string;
  sessionId?: string;
  academicYear?: string;
  studentUserId?: string | null;
  raisedBy?: string;
  departmentId?: string;
  campusId?: string;
  critical?: boolean;
  includeManagement?: boolean;
}

export interface PushAdapter {
  sendGenericUpdate(userIds: string[]): Promise<void>;
}

export interface EmailAdapter {
  sendUpdateEmail(toUserIds: string[]): Promise<void>;
}

const noopPush: PushAdapter = {
  async sendGenericUpdate() {
    // Wired to FCM/APNs credentials when configured
  },
};

const noopEmail: EmailAdapter = {
  async sendUpdateEmail() {
    // Wired to Cloudflare Email Service / SMTP adapter when configured
  },
};

/**
 * Processes an EVENTS queue message idempotently using processed_events.
 * Push/email messages contain NO student names or incident details ("You have a new update").
 */
export async function processQueueEvent(
  env: JobsEnv,
  payload: QueueEventPayload,
  push: PushAdapter = noopPush,
  email: EmailAdapter = noopEmail
): Promise<{ processed: boolean }> {
  const db = createCoreDb(env.DB);
  const now = nowUtcIso();

  const insertRes = await env.DB.prepare(
    "INSERT OR IGNORE INTO processed_events (event_id, processed_at) VALUES (?1, ?2)"
  )
    .bind(payload.id, now)
    .run();

  if ((insertRes.meta?.changes ?? 0) === 0) {
    return { processed: false };
  }

  if (payload.type === "attendance.submitted" && payload.sessionId) {
    await recalculateSummaryForSession(
      env,
      payload.sessionId,
      payload.academicYear ?? "2026-27"
    );
    return { processed: true };
  }

  const targetSet = new Set<string>(
    [payload.studentUserId, payload.raisedBy].filter(
      (id): id is string => Boolean(id)
    )
  );

  if (payload.type === "issue.raised" && payload.departmentId) {
    const hods = await db
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .where(
        and(
          eq(userRoles.role, "hod"),
          eq(userRoles.departmentId, payload.departmentId)
        )
      );
    for (const h of hods) targetSet.add(h.userId);
  }

  if (
    (payload.type === "issue.escalated" ||
      payload.type === "card.hold_overdue" ||
      (payload.type === "issue.raised" && payload.critical)) &&
    payload.campusId
  ) {
    const admins = await db
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .where(
        and(
          eq(userRoles.role, "campus_admin"),
          eq(userRoles.campusId, payload.campusId)
        )
      );
    for (const a of admins) targetSet.add(a.userId);
  }

  if (payload.type === "issue.escalated" && payload.includeManagement) {
    const mgmt = await db
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .where(eq(userRoles.role, "management"));
    for (const m of mgmt) targetSet.add(m.userId);
  }

  const targets = Array.from(targetSet);

  for (const userId of targets) {
    await db.insert(notifications).values({
      id: uuidv7(),
      userId,
      type: payload.type,
      refId: payload.issueId ?? null,
      createdAt: now,
    });
  }

  if (targets.length > 0) {
    await push.sendGenericUpdate(targets);
    await email.sendUpdateEmail(targets);
  }

  return { processed: true };
}

export async function checkOverdueCardHolds(
  env: JobsEnv,
  nowIso: string = nowUtcIso(),
  push: PushAdapter = noopPush,
  email: EmailAdapter = noopEmail
): Promise<{ alerted: number }> {
  const db = createCoreDb(env.DB);
  const overdue = await db
    .select({
      custodyId: cardCustody.id,
      issueId: cardCustody.issueId,
      campusId: departments.campusId,
    })
    .from(cardCustody)
    .innerJoin(idCards, eq(cardCustody.cardId, idCards.id))
    .innerJoin(students, eq(idCards.studentId, students.id))
    .innerJoin(sections, eq(students.sectionId, sections.id))
    .innerJoin(departments, eq(sections.departmentId, departments.id))
    .where(and(isNull(cardCustody.releasedAt), lt(cardCustody.dueAt, nowIso)));

  const dateKey = nowIso.slice(0, 10);
  let alerted = 0;
  for (const row of overdue) {
    const res = await processQueueEvent(
      env,
      {
        id: `hold-overdue:${row.custodyId}:${dateKey}`,
        type: "card.hold_overdue",
        issueId: row.issueId,
        campusId: row.campusId,
      },
      push,
      email
    );
    if (res.processed) alerted++;
  }
  return { alerted };
}

export async function exportNightlyAuditLog(env: JobsEnv, sinceIso?: string) {
  const db = createCoreDb(env.DB);
  const yesterday =
    sinceIso ?? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const rows = await db
    .select()
    .from(auditLog)
    .where(gte(auditLog.createdAt, yesterday))
    .orderBy(asc(auditLog.createdAt));

  const dateKey = new Date().toISOString().slice(0, 10);
  const key = `audit-exports/${dateKey}.ndjson`;
  const ndjson = rows.map((r) => JSON.stringify(r)).join("\n");
  const storage = getStorageAdapter(env);
  await storage.upload(key, ndjson, {
    contentType: "application/x-ndjson",
  });
  return { key, count: rows.length };
}

export async function recalculateSummaryForSession(
  env: JobsEnv,
  sessionId: string,
  academicYear: string
): Promise<{ updated: number }> {
  const attDb = createAttendanceDb(getAttendanceD1(env, academicYear));
  const coreDb = createCoreDb(env.DB);

  const [session] = await attDb
    .select({ subjectId: classSessions.subjectId })
    .from(classSessions)
    .where(eq(classSessions.id, sessionId))
    .limit(1);
  if (!session) return { updated: 0 };

  const sessionStudents = await attDb
    .select({ studentId: attendance.studentId })
    .from(attendance)
    .where(eq(attendance.sessionId, sessionId));
  const studentIds = sessionStudents.map((s) => s.studentId);
  if (studentIds.length === 0) return { updated: 0 };

  const rawRows = await attDb
    .select({
      studentId: attendance.studentId,
      status: attendance.status,
    })
    .from(attendance)
    .innerJoin(classSessions, eq(attendance.sessionId, classSessions.id))
    .where(
      and(
        eq(classSessions.subjectId, session.subjectId),
        eq(classSessions.status, "submitted"),
        inArray(attendance.studentId, studentIds)
      )
    );

  const counts = new Map<string, { held: number; attended: number }>();
  for (const r of rawRows) {
    const entry = counts.get(r.studentId) ?? { held: 0, attended: 0 };
    entry.held += 1;
    if (isAttendedStatus(r.status)) entry.attended += 1;
    counts.set(r.studentId, entry);
  }

  for (const [studentId, c] of counts.entries()) {
    await coreDb
      .insert(attendanceSummary)
      .values({
        studentId,
        subjectId: session.subjectId,
        academicYear,
        held: c.held,
        attended: c.attended,
      })
      .onConflictDoUpdate({
        target: [
          attendanceSummary.studentId,
          attendanceSummary.subjectId,
          attendanceSummary.academicYear,
        ],
        set: { held: c.held, attended: c.attended },
      });
  }

  return { updated: counts.size };
}

export async function repairAttendanceSummary(
  env: JobsEnv,
  academicYear = "2026-27"
): Promise<{ repaired: number }> {
  const attDb = createAttendanceDb(getAttendanceD1(env, academicYear));
  const coreDb = createCoreDb(env.DB);

  const rawRows = await attDb
    .select({
      studentId: attendance.studentId,
      subjectId: classSessions.subjectId,
      status: attendance.status,
    })
    .from(attendance)
    .innerJoin(classSessions, eq(attendance.sessionId, classSessions.id))
    .where(eq(classSessions.status, "submitted"));

  const counts = new Map<string, { studentId: string; subjectId: string; held: number; attended: number }>();
  for (const r of rawRows) {
    const key = `${r.studentId}:${r.subjectId}`;
    const entry = counts.get(key) ?? {
      studentId: r.studentId,
      subjectId: r.subjectId,
      held: 0,
      attended: 0,
    };
    entry.held += 1;
    if (isAttendedStatus(r.status)) entry.attended += 1;
    counts.set(key, entry);
  }

  for (const entry of counts.values()) {
    await coreDb
      .insert(attendanceSummary)
      .values({
        studentId: entry.studentId,
        subjectId: entry.subjectId,
        academicYear,
        held: entry.held,
        attended: entry.attended,
      })
      .onConflictDoUpdate({
        target: [
          attendanceSummary.studentId,
          attendanceSummary.subjectId,
          attendanceSummary.academicYear,
        ],
        set: { held: entry.held, attended: entry.attended },
      });
  }
  return { repaired: counts.size };
}

const jobsWorker: ExportedHandler<JobsEnv> = {
  async queue(batch, env): Promise<void> {
    for (const msg of batch.messages) {
      await processQueueEvent(env, msg.body as QueueEventPayload);
      msg.ack();
    }
  },
  async scheduled(_controller, env, _ctx): Promise<void> {
    await exportNightlyAuditLog(env);
    await checkOverdueCardHolds(env);
    await repairAttendanceSummary(env);
  },
};

export default jobsWorker;
