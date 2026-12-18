import { WorkflowEntrypoint } from "cloudflare:workers";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { createCoreDb, departments, issueActions, issues } from "@campus/db";
import { addWorkingHours, nowUtcIso, uuidv7 } from "@campus/shared";
import type { Env } from "../types";

export interface IssueTimerPayload {
  issueId: string;
  ackDueAt: string;
  campusId?: string;
}

export class IssueTimers extends WorkflowEntrypoint<Env, IssueTimerPayload> {
  async run(
    event: WorkflowEvent<IssueTimerPayload>,
    step: WorkflowStep
  ): Promise<void> {
    const { issueId, ackDueAt } = event.payload;

    await step.sleepUntil("wait-hod-ack", new Date(ackDueAt));

    const ackResult = await step.do("check-hod-ack", async () => {
      const db = createCoreDb(this.env.DB);
      const [row] = await db
        .select({
          status: issues.status,
          escalationLevel: issues.escalationLevel,
          campusId: departments.campusId,
        })
        .from(issues)
        .innerJoin(departments, eq(issues.departmentId, departments.id))
        .where(eq(issues.id, issueId))
        .limit(1);

      if (!row) return { done: true, missed: false, campusId: null };
      if (row.status === "dismissed" || row.status === "closed") {
        return { done: true, missed: false, campusId: row.campusId };
      }
      if (row.status !== "raised") {
        return { done: false, missed: false, campusId: row.campusId };
      }

      await db
        .update(issues)
        .set({ escalationLevel: row.escalationLevel + 1 })
        .where(eq(issues.id, issueId));
      return { done: false, missed: true, campusId: row.campusId };
    });

    if (ackResult.done) return;

    if (ackResult.missed && this.env.EVENTS) {
      await step.do("notify-ack-overdue", async () => {
        await this.env.EVENTS.send({
          id: uuidv7(),
          type: "issue.escalated",
          issueId,
          campusId: ackResult.campusId ?? event.payload.campusId,
          reason: "HOD acknowledgement overdue",
        });
      });
    }

    const replyDeadline = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    await step.sleepUntil("wait-student-reply", new Date(replyDeadline));

    const replyState = await step.do("check-student-reply", async () => {
      const db = createCoreDb(this.env.DB);
      const [row] = await db
        .select({
          status: issues.status,
          version: issues.version,
          campusId: departments.campusId,
        })
        .from(issues)
        .innerJoin(departments, eq(issues.departmentId, departments.id))
        .where(eq(issues.id, issueId))
        .limit(1);

      if (!row || row.status === "dismissed" || row.status === "closed") {
        return { done: true, campusId: row?.campusId ?? null };
      }
      if (row.status === "awaiting_response") {
        const now = nowUtcIso();
        const reviewDueAt = addWorkingHours(now, 72);
        await this.env.DB.prepare(
          "INSERT OR IGNORE INTO users (id, login_id, name, password_hash, must_change_password, status, created_at) VALUES ('system', 'SYSTEM', 'System Workflow', '!disabled', 0, 'disabled', ?1)"
        )
          .bind(now)
          .run();
        await db.batch([
          db
            .update(issues)
            .set({
              status: "under_review",
              version: row.version + 1,
              updatedAt: now,
              dueAt: reviewDueAt,
            })
            .where(eq(issues.id, issueId)),
          db.insert(issueActions).values({
            id: uuidv7(),
            issueId,
            actorId: "system",
            action: "under_review",
            note: "Student reply deadline passed",
            createdAt: now,
          }),
        ]);
      }
      return { done: false, campusId: row.campusId };
    });

    if (replyState.done) return;

    const actionDueAt = addWorkingHours(new Date().toISOString(), 72);
    await step.sleepUntil("wait-hod-action", new Date(actionDueAt));

    const actionMissed = await step.do("check-hod-action", async () => {
      const db = createCoreDb(this.env.DB);
      const [row] = await db
        .select({
          status: issues.status,
          escalationLevel: issues.escalationLevel,
          campusId: departments.campusId,
        })
        .from(issues)
        .innerJoin(departments, eq(issues.departmentId, departments.id))
        .where(eq(issues.id, issueId))
        .limit(1);

      if (
        row &&
        (row.status === "acknowledged" ||
          row.status === "awaiting_response" ||
          row.status === "under_review")
      ) {
        await db
          .update(issues)
          .set({ escalationLevel: row.escalationLevel + 1 })
          .where(eq(issues.id, issueId));
        return { missed: true, campusId: row.campusId };
      }
      return { missed: false, campusId: row?.campusId ?? null };
    });

    if (actionMissed.missed && this.env.EVENTS) {
      await step.do("notify-action-overdue", async () => {
        await this.env.EVENTS.send({
          id: uuidv7(),
          type: "issue.escalated",
          issueId,
          campusId: actionMissed.campusId ?? event.payload.campusId,
          includeManagement: true,
          reason: "HOD action overdue",
        });
      });
    }
  }
}
