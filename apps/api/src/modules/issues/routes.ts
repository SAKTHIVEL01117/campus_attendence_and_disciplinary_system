import { Hono } from "hono";
import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import {
  createCoreDb,
  departments,
  issueActions,
  issueCategories,
  issueEvidence,
  issues,
  sections,
  students,
} from "@campus/db";
import {
  addWorkingHours,
  AppealDecisionInputSchema,
  AppealInputSchema,
  canTransitionIssue,
  CreateIssueInputSchema,
  CursorQuerySchema,
  IssueActionInputSchema,
  nowUtcIso,
  StudentReplyInputSchema,
  uuidv7,
  type IssueStatus,
} from "@campus/shared";
import { AppError, decodeCursor, encodeCursor, ok, okList, parseJsonBody } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { idempotencyMiddleware } from "../../middleware/idempotency";
import { requirePermission } from "../../middleware/permissions";
import type { AppEnv, AuthUser } from "../../types";
import { writeAuditLog } from "../audit/repo";

export const issuesRoutes = new Hono<AppEnv>();

issuesRoutes.use("/issues*", requireAuth, idempotencyMiddleware);

async function enqueueEvent(
  queue: Queue | undefined,
  event: Record<string, unknown>
) {
  if (!queue) return;
  try {
    await queue.send({ id: uuidv7(), ...event });
  } catch {
    // Queue delivery is best-effort in local/test without queue binding
  }
}

async function getScopedIssue(
  db: ReturnType<typeof createCoreDb>,
  issueId: string,
  user: AuthUser
) {
  const [row] = await db
    .select({
      issue: issues,
      studentRegisterNo: students.registerNo,
      studentName: students.name,
      studentUserId: students.userId,
      sectionName: sections.name,
      departmentCode: departments.code,
      campusId: departments.campusId,
      categoryName: issueCategories.name,
      severity: issueCategories.severity,
    })
    .from(issues)
    .innerJoin(students, eq(issues.studentId, students.id))
    .innerJoin(sections, eq(students.sectionId, sections.id))
    .innerJoin(departments, eq(issues.departmentId, departments.id))
    .innerJoin(issueCategories, eq(issues.categoryId, issueCategories.id))
    .where(eq(issues.id, issueId))
    .limit(1);

  if (!row) throw new AppError(404, "NOT_FOUND", "Issue not found.");

  if (user.role === "super_admin") return row;
  if (user.role === "campus_admin" && row.campusId === user.campusId) return row;
  if (user.role === "hod" && row.issue.departmentId === user.departmentId) return row;
  if (user.role === "staff" && row.issue.raisedBy === user.id) return row;
  if (user.role === "student" && row.studentUserId === user.id) return row;

  throw new AppError(403, "FORBIDDEN", "You cannot access this issue.");
}

issuesRoutes.post("/issues", requirePermission("raise_issue"), async (c) => {
  const parsed = CreateIssueInputSchema.safeParse(await parseJsonBody(c));
  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid issue."
    );
  }

  const actor = c.get("user");
  const db = createCoreDb(c.env.DB);

  const [student] = await db
    .select({
      id: students.id,
      userId: students.userId,
      departmentId: sections.departmentId,
      campusId: departments.campusId,
    })
    .from(students)
    .innerJoin(sections, eq(students.sectionId, sections.id))
    .innerJoin(departments, eq(sections.departmentId, departments.id))
    .where(eq(students.id, parsed.data.studentId))
    .limit(1);

  if (!student) throw new AppError(404, "NOT_FOUND", "Student not found.");
  if (actor.role !== "super_admin" && actor.campusId !== student.campusId) {
    throw new AppError(403, "FORBIDDEN", "Cannot raise issue outside your campus.");
  }

  const [cat] = await db
    .select()
    .from(issueCategories)
    .where(eq(issueCategories.id, parsed.data.categoryId))
    .limit(1);
  if (!cat) throw new AppError(404, "NOT_FOUND", "Issue category not found.");

  const id = uuidv7();
  const actionId = uuidv7();
  const now = nowUtcIso();
  const ackDueAt = addWorkingHours(now, 24);
  const escalationLevel = cat.severity === "critical" ? 1 : 0;

  await db.batch([
    db.insert(issues).values({
      id,
      studentId: student.id,
      departmentId: student.departmentId,
      categoryId: cat.id,
      raisedBy: actor.id,
      description: parsed.data.description,
      location: parsed.data.location ?? null,
      status: "raised",
      escalationLevel,
      version: 1,
      occurredAt: parsed.data.occurredAt ?? now,
      createdAt: now,
      updatedAt: now,
      dueAt: ackDueAt,
    }),
    db.insert(issueActions).values({
      id: actionId,
      issueId: id,
      actorId: actor.id,
      action: "raised",
      note: parsed.data.description,
      createdAt: now,
    }),
  ]);

  await writeAuditLog(db, {
    actorId: actor.id,
    action: "issues.raised",
    entity: "issues",
    entityId: id,
  });

  if (c.env.ISSUE_TIMERS) {
    try {
      await c.env.ISSUE_TIMERS.create({
        id,
        params: { issueId: id, ackDueAt, campusId: student.campusId },
      });
    } catch {
      // Ignore if workflow binding is stubbed in unit tests
    }
  }

  await enqueueEvent(c.env.EVENTS, {
    type: "issue.raised",
    issueId: id,
    departmentId: student.departmentId,
    campusId: student.campusId,
    critical: cat.severity === "critical",
  });

  return ok(
    c,
    {
      id,
      status: "raised",
      escalationLevel,
      version: 1,
      dueAt: ackDueAt,
    },
    201
  );
});

issuesRoutes.get("/issues", async (c) => {
  const user = c.get("user");
  if (user.role === "management" || user.role === "security") {
    throw new AppError(403, "FORBIDDEN", "Not allowed to view issues.");
  }

  const queryParsed = CursorQuerySchema.safeParse(c.req.query());
  if (!queryParsed.success) {
    throw new AppError(422, "VALIDATION_ERROR", "Invalid pagination query.");
  }
  const { cursor, direction, limit } = queryParsed.data;
  const statusFilter = c.req.query("status")?.trim();
  const decoded = decodeCursor(cursor);
  const db = createCoreDb(c.env.DB);

  const conditions = [];
  if (user.role === "campus_admin") {
    if (!user.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
    conditions.push(eq(departments.campusId, user.campusId));
  } else if (user.role === "hod") {
    if (!user.departmentId) throw new AppError(403, "FORBIDDEN", "No dept scope.");
    conditions.push(eq(issues.departmentId, user.departmentId));
  } else if (user.role === "staff") {
    conditions.push(eq(issues.raisedBy, user.id));
  } else if (user.role === "student") {
    conditions.push(eq(students.userId, user.id));
  }

  if (statusFilter) {
    conditions.push(eq(issues.status, statusFilter));
  }
  if (decoded) {
    conditions.push(
      direction === "next"
        ? lt(issues.id, decoded.id)
        : gt(issues.id, decoded.id)
    );
  }

  const rows = await db
    .select({
      id: issues.id,
      studentId: issues.studentId,
      studentRegisterNo: students.registerNo,
      departmentId: issues.departmentId,
      departmentCode: departments.code,
      categoryName: issueCategories.name,
      severity: issueCategories.severity,
      status: issues.status,
      escalationLevel: issues.escalationLevel,
      version: issues.version,
      dueAt: issues.dueAt,
      createdAt: issues.createdAt,
    })
    .from(issues)
    .innerJoin(students, eq(issues.studentId, students.id))
    .innerJoin(departments, eq(issues.departmentId, departments.id))
    .innerJoin(issueCategories, eq(issues.categoryId, issueCategories.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(issues.id))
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

issuesRoutes.get("/issues/:id", async (c) => {
  const user = c.get("user");
  if (user.role === "management" || user.role === "security") {
    throw new AppError(403, "FORBIDDEN", "Not allowed to view issues.");
  }
  const db = createCoreDb(c.env.DB);
  const row = await getScopedIssue(db, c.req.param("id"), user);

  const evidence = await db
    .select({
      id: issueEvidence.id,
      sha256: issueEvidence.sha256,
      uploadedAt: issueEvidence.uploadedAt,
    })
    .from(issueEvidence)
    .where(eq(issueEvidence.issueId, row.issue.id));

  const actions = await db
    .select({
      id: issueActions.id,
      actorId: issueActions.actorId,
      action: issueActions.action,
      note: issueActions.note,
      createdAt: issueActions.createdAt,
    })
    .from(issueActions)
    .where(eq(issueActions.issueId, row.issue.id))
    .orderBy(asc(issueActions.createdAt));

  return ok(c, {
    ...row.issue,
    studentRegisterNo: row.studentRegisterNo,
    studentName: row.studentName,
    sectionName: row.sectionName,
    departmentCode: row.departmentCode,
    categoryName: row.categoryName,
    severity: row.severity,
    evidence,
    actions,
  });
});

issuesRoutes.post("/issues/:id/actions", async (c) => {
  const parsed = IssueActionInputSchema.safeParse(await parseJsonBody(c));
  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid action."
    );
  }

  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  const row = await getScopedIssue(db, c.req.param("id"), user);
  const { action, version, note } = parsed.data;
  const currentStatus = row.issue.status as IssueStatus;
  const now = nowUtcIso();

  if (action === "reassign") {
    if (user.role !== "super_admin" && user.role !== "campus_admin") {
      throw new AppError(403, "FORBIDDEN", "Only admins can reassign issues.");
    }
    const batchRes = await c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at) SELECT ?1, id, ?2, 'reassign', ?3, ?4 FROM issues WHERE id = ?5 AND version = ?6"
      ).bind(uuidv7(), user.id, note ?? "Reassigned", now, row.issue.id, version),
      c.env.DB.prepare(
        "UPDATE issues SET escalation_level = escalation_level + 1, version = version + 1, updated_at = ?1 WHERE id = ?2 AND version = ?3"
      ).bind(now, row.issue.id, version),
    ]);
    if ((batchRes[1]?.meta?.changes ?? 0) === 0) {
      throw new AppError(409, "ISSUE_CONFLICT", "This issue was updated. Reload it.");
    }
    await writeAuditLog(db, {
      actorId: user.id,
      action: "issues.reassigned",
      entity: "issues",
      entityId: row.issue.id,
      reason: note ?? null,
    });
    return ok(c, { id: row.issue.id, status: currentStatus, version: version + 1 });
  }

  if (user.role !== "hod") {
    throw new AppError(403, "FORBIDDEN", "Only the student's HOD can perform this action.");
  }

  if (row.issue.raisedBy === user.id && (action === "action_taken" || action === "dismiss")) {
    throw new AppError(
      403,
      "CANNOT_CLOSE_OWN_ISSUE",
      "A person who raised an issue cannot close or dismiss it alone."
    );
  }

  let targetStatus: IssueStatus;
  let nextDueAt: string | null = null;
  const stmts: D1PreparedStatement[] = [];

  if (action === "acknowledge") {
    if (!canTransitionIssue(currentStatus, "acknowledged")) {
      throw new AppError(409, "ILLEGAL_TRANSITION", `Cannot acknowledge from ${currentStatus}.`);
    }
    targetStatus = "awaiting_response";
    nextDueAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    stmts.push(
      c.env.DB.prepare(
        "INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at) SELECT ?1, id, ?2, 'acknowledge', ?3, ?4 FROM issues WHERE id = ?5 AND version = ?6"
      ).bind(uuidv7(), user.id, note ?? null, now, row.issue.id, version),
      c.env.DB.prepare(
        "INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at) SELECT ?1, id, ?2, 'notify_student', 'Student notified for reply', ?3 FROM issues WHERE id = ?4 AND version = ?5"
      ).bind(uuidv7(), user.id, now, row.issue.id, version)
    );
  } else if (action === "action_taken") {
    if (currentStatus !== "under_review" && currentStatus !== "awaiting_response") {
      throw new AppError(409, "ILLEGAL_TRANSITION", `Cannot act from ${currentStatus}.`);
    }
    targetStatus = "closed";
    nextDueAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    stmts.push(
      c.env.DB.prepare(
        "INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at) SELECT ?1, id, ?2, 'action_taken', ?3, ?4 FROM issues WHERE id = ?5 AND version = ?6"
      ).bind(uuidv7(), user.id, note ?? null, now, row.issue.id, version),
      c.env.DB.prepare(
        "INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at) SELECT ?1, id, ?2, 'close', 'Report sent to reporter and campus admin', ?3 FROM issues WHERE id = ?4 AND version = ?5"
      ).bind(uuidv7(), user.id, now, row.issue.id, version)
    );
  } else {
    if (!canTransitionIssue(currentStatus, "dismissed")) {
      throw new AppError(409, "ILLEGAL_TRANSITION", `Cannot dismiss from ${currentStatus}.`);
    }
    targetStatus = "dismissed";
    stmts.push(
      c.env.DB.prepare(
        "INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at) SELECT ?1, id, ?2, 'dismiss', ?3, ?4 FROM issues WHERE id = ?5 AND version = ?6"
      ).bind(uuidv7(), user.id, note ?? null, now, row.issue.id, version)
    );
  }

  stmts.push(
    c.env.DB.prepare(
      "UPDATE issues SET status = ?1, version = version + 1, updated_at = ?2, due_at = ?3 WHERE id = ?4 AND version = ?5"
    ).bind(targetStatus, now, nextDueAt, row.issue.id, version)
  );

  const batchRes = await c.env.DB.batch(stmts);
  if ((batchRes[batchRes.length - 1]?.meta?.changes ?? 0) === 0) {
    throw new AppError(409, "ISSUE_CONFLICT", "This issue was updated. Reload it.");
  }

  await writeAuditLog(db, {
    actorId: user.id,
    action: `issues.${action}`,
    entity: "issues",
    entityId: row.issue.id,
    reason: note ?? null,
  });

  await enqueueEvent(c.env.EVENTS, {
    type: `issue.${targetStatus}`,
    issueId: row.issue.id,
    studentUserId: row.studentUserId,
    raisedBy: row.issue.raisedBy,
    campusId: row.campusId,
  });

  return ok(c, {
    id: row.issue.id,
    status: targetStatus,
    version: version + 1,
    dueAt: nextDueAt,
  });
});

issuesRoutes.post(
  "/issues/:id/response",
  requirePermission("reply_appeal_issue"),
  async (c) => {
    const parsed = StudentReplyInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(
        422,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid reply."
      );
    }

    const user = c.get("user");
    const db = createCoreDb(c.env.DB);
    const row = await getScopedIssue(db, c.req.param("id"), user);

    if (row.issue.status !== "awaiting_response") {
      throw new AppError(409, "ILLEGAL_TRANSITION", "Issue is not awaiting a reply.");
    }

    const now = nowUtcIso();
    const reviewDueAt = addWorkingHours(now, 72);
    const batchRes = await c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at) SELECT ?1, id, ?2, 'student_reply', ?3, ?4 FROM issues WHERE id = ?5 AND version = ?6"
      ).bind(uuidv7(), user.id, parsed.data.note, now, row.issue.id, parsed.data.version),
      c.env.DB.prepare(
        "UPDATE issues SET status = 'under_review', version = version + 1, updated_at = ?1, due_at = ?2 WHERE id = ?3 AND version = ?4"
      ).bind(now, reviewDueAt, row.issue.id, parsed.data.version),
    ]);

    if ((batchRes[1]?.meta?.changes ?? 0) === 0) {
      throw new AppError(409, "ISSUE_CONFLICT", "This issue was updated. Reload it.");
    }

    return ok(c, {
      id: row.issue.id,
      status: "under_review",
      version: parsed.data.version + 1,
      dueAt: reviewDueAt,
    });
  }
);

issuesRoutes.post(
  "/issues/:id/appeal",
  requirePermission("reply_appeal_issue"),
  async (c) => {
    const parsed = AppealInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(
        422,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid appeal."
      );
    }

    const user = c.get("user");
    const db = createCoreDb(c.env.DB);
    const row = await getScopedIssue(db, c.req.param("id"), user);

    if (row.issue.status !== "closed") {
      throw new AppError(409, "ILLEGAL_TRANSITION", "Only closed issues can be appealed.");
    }

    const closedAtMs = new Date(row.issue.updatedAt).getTime();
    if (Date.now() - closedAtMs > 7 * 24 * 60 * 60 * 1000) {
      throw new AppError(409, "APPEAL_WINDOW_EXPIRED", "The 7-day appeal window has passed.");
    }

    const now = nowUtcIso();
    const batchRes = await c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at) SELECT ?1, id, ?2, 'appeal', ?3, ?4 FROM issues WHERE id = ?5 AND version = ?6"
      ).bind(uuidv7(), user.id, parsed.data.note, now, row.issue.id, parsed.data.version),
      c.env.DB.prepare(
        "UPDATE issues SET status = 'appealed', version = version + 1, updated_at = ?1, due_at = NULL WHERE id = ?2 AND version = ?3"
      ).bind(now, row.issue.id, parsed.data.version),
    ]);

    if ((batchRes[1]?.meta?.changes ?? 0) === 0) {
      throw new AppError(409, "ISSUE_CONFLICT", "This issue was updated. Reload it.");
    }

    await writeAuditLog(db, {
      actorId: user.id,
      action: "issues.appealed",
      entity: "issues",
      entityId: row.issue.id,
    });

    return ok(c, {
      id: row.issue.id,
      status: "appealed",
      version: parsed.data.version + 1,
    });
  }
);

issuesRoutes.post(
  "/issues/:id/appeal-decision",
  requirePermission("decide_appeal"),
  async (c) => {
    const parsed = AppealDecisionInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(
        422,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid decision."
      );
    }

    const user = c.get("user");
    const db = createCoreDb(c.env.DB);
    const row = await getScopedIssue(db, c.req.param("id"), user);

    if (row.issue.status !== "appealed") {
      throw new AppError(409, "ILLEGAL_TRANSITION", "Issue is not appealed.");
    }

    const priorActions = await db
      .select({ actorId: issueActions.actorId, action: issueActions.action })
      .from(issueActions)
      .where(
        and(
          eq(issueActions.issueId, row.issue.id),
          sql`action IN ('action_taken', 'dismiss')`
        )
      );

    if (priorActions.some((a) => a.actorId === user.id)) {
      throw new AppError(
        403,
        "CANNOT_DECIDE_OWN_APPEAL",
        "You cannot decide an appeal on an action you took."
      );
    }

    const now = nowUtcIso();
    const batchRes = await c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at) SELECT ?1, id, ?2, 'appeal_decision', ?3, ?4 FROM issues WHERE id = ?5 AND version = ?6"
      ).bind(
        uuidv7(),
        user.id,
        `${parsed.data.decision}: ${parsed.data.note}`,
        now,
        row.issue.id,
        parsed.data.version
      ),
      c.env.DB.prepare(
        "UPDATE issues SET status = 'closed', version = version + 1, updated_at = ?1 WHERE id = ?2 AND version = ?3"
      ).bind(now, row.issue.id, parsed.data.version),
    ]);

    if ((batchRes[1]?.meta?.changes ?? 0) === 0) {
      throw new AppError(409, "ISSUE_CONFLICT", "This issue was updated. Reload it.");
    }

    await writeAuditLog(db, {
      actorId: user.id,
      action: "issues.appeal_decided",
      entity: "issues",
      entityId: row.issue.id,
      reason: parsed.data.note,
    });

    return ok(c, {
      id: row.issue.id,
      status: "closed",
      decision: parsed.data.decision,
      version: parsed.data.version + 1,
    });
  }
);
