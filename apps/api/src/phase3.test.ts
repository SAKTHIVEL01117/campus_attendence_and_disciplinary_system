import { DatabaseSync } from "node:sqlite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { nowUtcIso, TOTP_REQUIRED_ROLES, uuidv7, type Role } from "@campus/shared";
import { app } from "./app";
import {
  encryptTotpSecret,
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
} from "./lib/crypto";
import { clearRateLimitForTests } from "./modules/auth/service";
import {
  processQueueEvent,
  repairAttendanceSummary,
} from "../../jobs/src/index";
import { MemoryStorageAdapter } from "@campus/storage";
import {
  applyAttendanceMigrations,
  applyCoreMigrations,
  createSqliteD1,
} from "./test-utils";

const TEST_KEY =
  "807ae4f8617e27314d377e7aafd32352f0624a95f16d30bf48ad181d4fc77908";

describe("Phase 3: Timetable, Attendance Scans, Offline Idempotency, Corrections & Summaries", () => {
  let coreSqlite: DatabaseSync;
  let attSqlite: DatabaseSync;
  let coreDb: D1Database;
  let attDb: D1Database;
  let storage: MemoryStorageAdapter;
  let env: Record<string, unknown>;
  let tokens: Record<string, string>;
  let passHash: string;
  let encTotp: string;
  let ids: {
    campusA: string;
    deptCse: string;
    deptEce: string;
    secCse: string;
    secEce: string;
    subCse: string;
    staffId: string;
    hodCseId: string;
    hodEceId: string;
    student1: string;
    student2: string;
    studentBlocked: string;
    studentOtherSec: string;
  };

  beforeAll(async () => {
    passHash = await hashPassword("Password@2026");
    encTotp = await encryptTotpSecret("JBSWY3DPEHPK3PXP", TEST_KEY);
  });

  beforeEach(async () => {
    clearRateLimitForTests();
    coreSqlite = new DatabaseSync(":memory:");
    attSqlite = new DatabaseSync(":memory:");
    applyCoreMigrations(coreSqlite);
    applyAttendanceMigrations(attSqlite);
    coreDb = createSqliteD1(coreSqlite);
    attDb = createSqliteD1(attSqlite);
    storage = new MemoryStorageAdapter();
    env = {
      ENVIRONMENT: "test",
      APP_ORIGIN: "http://localhost:3000",
      MIN_APP_VERSION: "1.0.0",
      DB: coreDb,
      ATT_2026: attDb,
      STORAGE: storage,
      TOTP_ENCRYPTION_KEY: TEST_KEY,
      PASS_SIGNING_KEY: TEST_KEY,
    };

    const now = nowUtcIso();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    const campusA = uuidv7();
    const deptCse = uuidv7();
    const deptEce = uuidv7();
    const secCse = uuidv7();
    const secEce = uuidv7();
    const subCse = uuidv7();

    coreSqlite
      .prepare("INSERT INTO campuses (id, code, name) VALUES (?, 'CMA', 'Campus A')")
      .run(campusA);
    coreSqlite
      .prepare(
        "INSERT INTO departments (id, campus_id, code, name) VALUES (?, ?, 'CSE', 'CSE'), (?, ?, 'ECE', 'ECE')"
      )
      .run(deptCse, campusA, deptEce, campusA);
    coreSqlite
      .prepare(
        "INSERT INTO sections (id, department_id, batch_year, name) VALUES (?, ?, 2024, 'III-A'), (?, ?, 2024, 'III-B')"
      )
      .run(secCse, deptCse, secEce, deptEce);
    coreSqlite
      .prepare(
        "INSERT INTO subjects (id, department_id, code, name) VALUES (?, ?, 'CS301', 'Algorithms')"
      )
      .run(subCse, deptCse);

    const roleSeeds: Array<{
      key: string;
      role: Role;
      loginId: string;
      campusId: string | null;
      deptId: string | null;
    }> = [
      { key: "campus_admin", role: "campus_admin", loginId: "CA01", campusId: campusA, deptId: null },
      { key: "hod_cse", role: "hod", loginId: "HOD_CSE", campusId: campusA, deptId: deptCse },
      { key: "hod_ece", role: "hod", loginId: "HOD_ECE", campusId: campusA, deptId: deptEce },
      { key: "staff", role: "staff", loginId: "ST01", campusId: campusA, deptId: null },
      { key: "student", role: "student", loginId: "912822104001", campusId: campusA, deptId: null },
    ];

    tokens = {};
    let staffId = "";
    let hodCseId = "";
    let hodEceId = "";
    let studentUser1 = "";

    for (const s of roleSeeds) {
      const uid = uuidv7();
      if (s.key === "staff") staffId = uid;
      if (s.key === "hod_cse") hodCseId = uid;
      if (s.key === "hod_ece") hodEceId = uid;
      if (s.key === "student") studentUser1 = uid;

      const totpVal = TOTP_REQUIRED_ROLES.has(s.role) ? encTotp : null;
      coreSqlite
        .prepare(
          "INSERT INTO users (id, login_id, name, password_hash, totp_secret_enc, must_change_password, status, created_at) VALUES (?, ?, ?, ?, ?, 0, 'active', ?)"
        )
        .run(uid, s.loginId, s.key, passHash, totpVal, now);
      coreSqlite
        .prepare(
          "INSERT INTO user_roles (id, user_id, role, campus_id, department_id) VALUES (?, ?, ?, ?, ?)"
        )
        .run(uuidv7(), uid, s.role, s.campusId, s.deptId);

      const raw = generateOpaqueToken();
      const hash = await sha256Hex(raw);
      coreSqlite
        .prepare(
          "INSERT INTO sessions (token_hash, user_id, device_id, created_at, last_seen_at, expires_at) VALUES (?, ?, 'android-client', ?, ?, ?)"
        )
        .run(hash, uid, now, now, expiresAt);
      tokens[s.key] = raw;
    }

    const student1 = uuidv7();
    const student2 = uuidv7();
    const studentBlocked = uuidv7();
    const studentOtherSec = uuidv7();

    coreSqlite
      .prepare(
        "INSERT INTO students (id, user_id, register_no, name, section_id, status) VALUES (?, ?, '912822104001', 'Aravind', ?, 'active'), (?, NULL, '912822104002', 'Divya', ?, 'active'), (?, NULL, '912822104003', 'Blocked Stu', ?, 'active'), (?, NULL, '912822104004', 'Other Sec', ?, 'active')"
      )
      .run(
        student1,
        studentUser1,
        secCse,
        student2,
        secCse,
        studentBlocked,
        secCse,
        studentOtherSec,
        secEce
      );

    coreSqlite
      .prepare(
        "INSERT INTO id_cards (id, student_id, barcode_value, status, issued_at) VALUES (?, ?, 'BC-1', 'active', ?), (?, ?, 'BC-2', 'active', ?), (?, ?, 'BC-BLK', 'blocked', ?), (?, ?, 'BC-OTH', 'active', ?)"
      )
      .run(
        uuidv7(),
        student1,
        now,
        uuidv7(),
        student2,
        now,
        uuidv7(),
        studentBlocked,
        now,
        uuidv7(),
        studentOtherSec,
        now
      );

    ids = {
      campusA,
      deptCse,
      deptEce,
      secCse,
      secEce,
      subCse,
      staffId,
      hodCseId,
      hodEceId,
      student1,
      student2,
      studentBlocked,
      studentOtherSec,
    };
  });

  it("enforces timetable scope, session scans, idempotency, immutability, corrections, and summary math", async () => {
    // 1. Cross-dept HOD cannot create slot in CSE
    const badSlot = await app.request(
      "/api/v1/timetable",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_ece}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sectionId: ids.secCse,
          subjectId: ids.subCse,
          staffUserId: ids.staffId,
          weekday: 1,
          startTime: "09:00",
          endTime: "09:50",
          validFrom: "2026-06-01",
        }),
      },
      env as never
    );
    expect(badSlot.status).toBe(403);

    // 2. CSE HOD creates timetable slot
    const slotRes = await app.request(
      "/api/v1/timetable",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sectionId: ids.secCse,
          subjectId: ids.subCse,
          staffUserId: ids.staffId,
          weekday: 1,
          startTime: "09:00",
          endTime: "09:50",
          validFrom: "2026-06-01",
        }),
      },
      env as never
    );
    expect(slotRes.status).toBe(201);
    const slotId = ((await slotRes.json()) as { data: { id: string } }).data.id;

    // 2b. Overlapping timetable slot returns 409 SCHEDULE_CONFLICT (H-1)
    const conflictSlot = await app.request(
      "/api/v1/timetable",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sectionId: ids.secCse,
          subjectId: ids.subCse,
          staffUserId: ids.staffId,
          weekday: 1,
          startTime: "09:15",
          endTime: "10:05",
          validFrom: "2026-06-01",
        }),
      },
      env as never
    );
    expect(conflictSlot.status).toBe(409);

    // 3. Staff opens session
    const sessRes = await app.request(
      "/api/v1/sessions",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.staff}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ slotId, date: "2026-12-17" }),
      },
      env as never
    );
    expect(sessRes.status).toBe(201);
    const sessionId = ((await sessRes.json()) as { data: { id: string } }).data.id;

    // 4. Batch scan: valid, duplicate student, blocked card, wrong section, clock skew
    const cid1 = uuidv7();
    const scanRes = await app.request(
      `/api/v1/sessions/${sessionId}/scans`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.staff}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          scans: [
            {
              clientScanId: cid1,
              barcode: "BC-1",
              method: "barcode",
              scannedAt: "2026-12-17T03:35:00.000Z",
            },
            {
              clientScanId: uuidv7(),
              barcode: "BC-1",
              method: "barcode",
            },
            {
              clientScanId: uuidv7(),
              barcode: "BC-BLK",
              method: "barcode",
            },
            {
              clientScanId: uuidv7(),
              barcode: "BC-OTH",
              method: "barcode",
            },
          ],
        }),
      },
      env as never
    );
    expect(scanRes.status).toBe(200);
    const scanJson = (await scanRes.json()) as {
      data: { results: Array<{ outcome: string; clockSkew?: boolean }> };
    };
    expect(scanJson.data.results[0]!.outcome).toBe("accepted");
    expect(scanJson.data.results[0]!.clockSkew).toBe(true);
    expect(scanJson.data.results[1]!.outcome).toBe("already_scanned");
    expect(scanJson.data.results[2]!.outcome).toBe("card_blocked");
    expect(scanJson.data.results[3]!.outcome).toBe("wrong_section");

    // 5. Re-sending same clientScanId is a duplicate_sync no-op
    const dupSync = await app.request(
      `/api/v1/sessions/${sessionId}/scans`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.staff}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          scans: [{ clientScanId: cid1, barcode: "BC-1", method: "barcode" }],
        }),
      },
      env as never
    );
    const dupJson = (await dupSync.json()) as {
      data: { results: Array<{ outcome: string }> };
    };
    expect(dupJson.data.results[0]!.outcome).toBe("duplicate_sync");

    // 6. Submit session marks unscanned students (student2, studentBlocked) as absent
    const submitRes = await app.request(
      `/api/v1/sessions/${sessionId}/submit`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.staff}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ headcount: 1 }),
      },
      env as never
    );
    expect(submitRes.status).toBe(200);
    const submitJson = (await submitRes.json()) as {
      data: { markedCount: number; absentMarked: number };
    };
    expect(submitJson.data.markedCount).toBe(1);
    expect(submitJson.data.absentMarked).toBe(2);

    // 7. Submitted session rejects further scans with 409
    const lateScan = await app.request(
      `/api/v1/sessions/${sessionId}/scans`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.staff}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          scans: [{ clientScanId: uuidv7(), barcode: "BC-2", method: "barcode" }],
        }),
      },
      env as never
    );
    expect(lateScan.status).toBe(409);

    // 8. Summary recalculation via queue job
    const jobsEnv = { DB: coreDb, ATT_2026: attDb, STORAGE: storage };
    await processQueueEvent(jobsEnv, {
      id: uuidv7(),
      type: "attendance.submitted",
      sessionId,
      academicYear: "2026-27",
    });

    const stuAtt = await app.request(
      "/api/v1/attendance/me",
      { headers: { authorization: `Bearer ${tokens.student}` } },
      env as never
    );
    expect(stuAtt.status).toBe(200);
    const stuAttJson = (await stuAtt.json()) as {
      data: { subjects: Array<{ held: number; attended: number }> };
    };
    expect(stuAttJson.data.subjects[0]!.held).toBe(1);
    expect(stuAttJson.data.subjects[0]!.attended).toBe(1);

    // 9. Staff requests correction for student2 -> ECE HOD gets 403 -> CSE HOD approves
    const corrReq = await app.request(
      "/api/v1/attendance/corrections",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.staff}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sessionId,
          studentId: ids.student2,
          requestedStatus: "on_duty",
          reason: "Representing college in symposium",
        }),
      },
      env as never
    );
    expect(corrReq.status).toBe(201);
    const corrAudit = coreSqlite
      .prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'attendance.correction_requested'")
      .get() as { c: number };
    expect(corrAudit.c).toBe(1);
    const corrId = ((await corrReq.json()) as { data: { id: string } }).data.id;

    const wrongHod = await app.request(
      `/api/v1/attendance/corrections/${corrId}`,
      {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${tokens.hod_ece}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          decision: "approved",
          reason: "Cross-dept attempt should fail",
        }),
      },
      env as never
    );
    expect(wrongHod.status).toBe(403);

    const approve = await app.request(
      `/api/v1/attendance/corrections/${corrId}`,
      {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          decision: "approved",
          reason: "Verified on-duty letter from dean",
        }),
      },
      env as never
    );
    expect(approve.status).toBe(200);

    // 10. Repair job updates summary for student2 to attended=1
    const repair = await repairAttendanceSummary(jobsEnv, "2026-27");
    expect(repair.repaired).toBe(3);
  });
});
