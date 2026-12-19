import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import type { StorageAdapter } from "@campus/storage";
import jobsWorker, {
  checkOverdueCardHolds,
  exportNightlyAuditLog,
  processQueueEvent,
  type JobsEnv,
} from "./index";

function createSqliteD1(sqlite: DatabaseSync): D1Database {
  const makeStatement = (sql: string, params: unknown[] = []) => {
    const isRead = /^\s*(SELECT|PRAGMA|WITH)\b/i.test(sql);
    const execAll = () => ({
      results: sqlite.prepare(sql).all(...(params as never[])) as Record<string, unknown>[],
      success: true,
      meta: {},
    });
    const execRun = () => {
      const info = sqlite.prepare(sql).run(...(params as never[]));
      return {
        results: [],
        success: true,
        meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
      };
    };
    return {
      bind: (...args: unknown[]) => makeStatement(sql, args),
      all: async () => execAll(),
      raw: async () => {
        const stmt = sqlite.prepare(sql);
        stmt.setReturnArrays(true);
        return stmt.all(...(params as never[])) as unknown as unknown[][];
      },
      first: async (col?: string) => {
        const row = sqlite.prepare(sql).get(...(params as never[])) as Record<string, unknown> | undefined;
        if (!row) return null;
        return col ? (row[col] ?? null) : row;
      },
      run: async () => execRun(),
      _execBatch: () => (isRead ? execAll() : execRun()),
    };
  };

  return {
    prepare: (sql: string) => makeStatement(sql) as unknown as D1PreparedStatement,
    batch: async (stmts: D1PreparedStatement[]) =>
      stmts.map((s) => (s as unknown as { _execBatch: () => unknown })._execBatch()) as D1Result[],
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 0, duration: 0 };
    },
    dump: async () => new ArrayBuffer(0),
    withSession: () => {
      throw new Error("not implemented");
    },
  } as unknown as D1Database;
}

function setupTestEnv() {
  const coreSqlite = new DatabaseSync(":memory:");
  const attSqlite = new DatabaseSync(":memory:");

  const coreDir = resolve(process.cwd(), "../../packages/db/migrations/core");
  coreSqlite.exec(readFileSync(resolve(coreDir, "0001_initial_core.sql"), "utf8"));
  coreSqlite.exec(readFileSync(resolve(coreDir, "0002_rate_limits.sql"), "utf8"));
  coreSqlite.exec(readFileSync(resolve(coreDir, "0003_system_user.sql"), "utf8"));

  const attDir = resolve(process.cwd(), "../../packages/db/migrations/attendance");
  attSqlite.exec(readFileSync(resolve(attDir, "0001_initial_attendance.sql"), "utf8"));

  const uploaded = new Map<string, string>();
  const storage: StorageAdapter = {
    async upload(key, data, options) {
      const text = typeof data === "string" ? data : new TextDecoder().decode(data);
      uploaded.set(key, text);
      return {
        key,
        contentType: options.contentType ?? "application/octet-stream",
        contentLength: text.length,
      };
    },
    async download() {
      return null;
    },
    async delete(key) {
      uploaded.delete(key);
    },
    async exists(key) {
      return uploaded.has(key);
    },
    async getMetadata() {
      return null;
    },
    async getSignedDownloadUrl() {
      return "https://example.invalid/signed";
    },
    async getSignedUploadUrl() {
      return "https://example.invalid/upload";
    },
  };

  const env = {
    DB: createSqliteD1(coreSqlite),
    ATT_2026: createSqliteD1(attSqlite),
    B2_ENDPOINT: "s3.us-east-005.backblazeb2.com",
    B2_REGION: "us-east",
    B2_BUCKET_NAME: "campus-disciplinary-system-staging",
    STORAGE: storage,
  } as unknown as JobsEnv & { STORAGE: StorageAdapter };

  return { coreSqlite, attSqlite, env, uploaded };
}

function seedCoreFixtures(sqlite: DatabaseSync) {
  const now = "2026-12-19T00:00:00.000Z";
  sqlite.exec(`
    INSERT INTO campuses (id, code, name) VALUES ('camp-1', 'CMA', 'Campus A');
    INSERT INTO departments (id, campus_id, code, name) VALUES ('dept-1', 'camp-1', 'CSE', 'Computer Science');
    INSERT INTO sections (id, department_id, batch_year, name) VALUES ('sec-1', 'dept-1', 2026, 'A');
    INSERT INTO subjects (id, department_id, code, name) VALUES ('sub-1', 'dept-1', 'CS101', 'Algorithms');
    INSERT INTO users (id, login_id, name, password_hash, status, created_at) VALUES
      ('u-hod', 'HOD1', 'HOD One', 'hash', 'active', '${now}'),
      ('u-admin', 'ADM1', 'Admin One', 'hash', 'active', '${now}'),
      ('u-staff', 'STF1', 'Staff One', 'hash', 'active', '${now}'),
      ('u-stu', 'STU1', 'Student One', 'hash', 'active', '${now}');
    INSERT INTO user_roles (id, user_id, role, campus_id, department_id) VALUES
      ('r-hod', 'u-hod', 'hod', 'camp-1', 'dept-1'),
      ('r-adm', 'u-admin', 'campus_admin', 'camp-1', NULL),
      ('r-stf', 'u-staff', 'staff', 'camp-1', 'dept-1'),
      ('r-stu', 'u-stu', 'student', 'camp-1', 'dept-1');
    INSERT INTO students (id, user_id, register_no, name, section_id) VALUES
      ('stu-1', 'u-stu', 'REG001', 'Student One', 'sec-1');
    INSERT INTO id_cards (id, student_id, barcode_value, status, issued_at) VALUES
      ('card-1', 'stu-1', 'BC-001', 'held', '${now}');
    INSERT INTO issue_categories (id, name, severity) VALUES ('cat-1', 'Dress Code', 'low');
    INSERT INTO issues (id, student_id, department_id, category_id, raised_by, description, status, occurred_at, created_at, updated_at) VALUES
      ('iss-1', 'stu-1', 'dept-1', 'cat-1', 'u-staff', 'Test issue', 'raised', '${now}', '${now}', '${now}');
  `);
}

describe("apps/jobs queue and scheduled handlers", () => {
  it("processes issue.raised once and ignores duplicate event IDs", async () => {
    const { coreSqlite, env } = setupTestEnv();
    seedCoreFixtures(coreSqlite);

    const push = { sendGenericUpdate: vi.fn(async () => {}) };
    const email = { sendUpdateEmail: vi.fn(async () => {}) };

    const first = await processQueueEvent(
      env,
      {
        id: "evt-1",
        type: "issue.raised",
        issueId: "iss-1",
        studentUserId: "u-stu",
        raisedBy: "u-staff",
        departmentId: "dept-1",
        campusId: "camp-1",
        critical: true,
      },
      push,
      email
    );
    expect(first.processed).toBe(true);
    expect(push.sendGenericUpdate).toHaveBeenCalledTimes(1);
    expect(email.sendUpdateEmail).toHaveBeenCalledTimes(1);

    const notifCount = coreSqlite
      .prepare("SELECT COUNT(*) AS cnt FROM notifications")
      .get() as { cnt: number };
    expect(notifCount.cnt).toBe(4);

    const duplicate = await processQueueEvent(
      env,
      {
        id: "evt-1",
        type: "issue.raised",
        issueId: "iss-1",
        studentUserId: "u-stu",
        raisedBy: "u-staff",
        departmentId: "dept-1",
        campusId: "camp-1",
        critical: true,
      },
      push,
      email
    );
    expect(duplicate.processed).toBe(false);
    expect(push.sendGenericUpdate).toHaveBeenCalledTimes(1);
  });

  it("handles unknown/invalid event payloads cleanly and does not ack on DB failure", async () => {
    const { env } = setupTestEnv();
    const ackOk = vi.fn();
    await jobsWorker.queue!(
      {
        queue: "campus-events-staging",
        messages: [
          {
            id: "m-1",
            timestamp: new Date(),
            attempts: 1,
            body: { id: "evt-unknown", type: "unknown.event" },
            ack: ackOk,
            retry: vi.fn(),
          },
        ],
        ackAll: vi.fn(),
        retryAll: vi.fn(),
      } as unknown as MessageBatch<unknown>,
      env,
      {} as ExecutionContext
    );
    expect(ackOk).toHaveBeenCalledTimes(1);

    const brokenEnv = {
      ...env,
      DB: {
        prepare: () => ({
          bind: () => ({
            run: async () => {
              throw new Error("D1 unavailable");
            },
          }),
        }),
      } as unknown as D1Database,
    } as JobsEnv;
    const ackFail = vi.fn();
    await expect(
      jobsWorker.queue!(
        {
          queue: "campus-events-staging",
          messages: [
            {
              id: "m-2",
              timestamp: new Date(),
              attempts: 1,
              body: { id: "evt-fail", type: "issue.raised" },
              ack: ackFail,
              retry: vi.fn(),
            },
          ],
          ackAll: vi.fn(),
          retryAll: vi.fn(),
        } as unknown as MessageBatch<unknown>,
        brokenEnv,
        {} as ExecutionContext
      )
    ).rejects.toThrow("D1 unavailable");
    expect(ackFail).not.toHaveBeenCalled();
  });

  it("runs scheduled tasks: audit export, overdue card holds, and attendance summary repair", async () => {
    const { coreSqlite, attSqlite, env, uploaded } = setupTestEnv();
    seedCoreFixtures(coreSqlite);

    coreSqlite.exec(`
      INSERT INTO audit_log (id, actor_id, action, entity, entity_id, created_at)
      VALUES ('aud-1', 'u-staff', 'issue.created', 'issues', 'iss-1', '${new Date().toISOString()}');
      INSERT INTO card_custody (id, card_id, issue_id, held_by, held_at, due_at)
      VALUES ('hold-1', 'card-1', 'iss-1', 'u-hod', '2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z');
    `);
    attSqlite.exec(`
      INSERT INTO class_sessions (id, slot_id, section_id, subject_id, staff_user_id, date, status, submitted_at)
      VALUES ('sess-1', 'slot-1', 'sec-1', 'sub-1', 'u-staff', '2026-12-18', 'submitted', '2026-12-18T10:00:00.000Z');
      INSERT INTO attendance (session_id, student_id, status, method, client_scan_id, scanned_at)
      VALUES ('sess-1', 'stu-1', 'present', 'barcode', 'cs-1', '2026-12-18T09:05:00.000Z');
    `);

    await jobsWorker.scheduled!(
      { cron: "0 20 * * *", scheduledTime: Date.now(), noRetry: vi.fn() },
      env,
      {} as ExecutionContext
    );

    const exportKey = Array.from(uploaded.keys()).find((k) =>
      k.startsWith("audit-exports/")
    );
    expect(exportKey).toBeDefined();
    expect(uploaded.get(exportKey!)).toContain("issue.created");

    const overdueRes = await checkOverdueCardHolds(env, "2026-12-19T00:00:00.000Z");
    expect(overdueRes.alerted).toBe(0); // already alerted for today by scheduled()

    const summary = coreSqlite
      .prepare("SELECT held, attended FROM attendance_summary WHERE student_id = 'stu-1' AND subject_id = 'sub-1'")
      .get() as { held: number; attended: number };
    expect(summary).toEqual({ held: 1, attended: 1 });

    const exp = await exportNightlyAuditLog(env, "2026-01-01T00:00:00.000Z");
    expect(exp.count).toBe(1);
  });
});
