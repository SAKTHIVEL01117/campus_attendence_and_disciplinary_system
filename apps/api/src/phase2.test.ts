import { DatabaseSync } from "node:sqlite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addWorkingDays,
  addWorkingHours,
  nowUtcIso,
  TOTP_REQUIRED_ROLES,
  uuidv7,
  type Role,
} from "@campus/shared";
import { app } from "./app";
import {
  encryptTotpSecret,
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  signHmacToken,
} from "./lib/crypto";
import { clearRateLimitForTests } from "./modules/auth/service";
import { checkOverdueCardHolds, processQueueEvent } from "../../jobs/src/index";
import { MemoryStorageAdapter } from "@campus/storage";
import {
  applyCoreMigrations,
  createSqliteD1,
} from "./test-utils";

const TEST_KEY =
  "807ae4f8617e27314d377e7aafd32352f0624a95f16d30bf48ad181d4fc77908";

describe("Phase 2: Issues, Evidence, Card Holds, Passes & Queue Idempotency", () => {
  let sqlite: DatabaseSync;
  let db: D1Database;
  let storage: MemoryStorageAdapter;
  let env: Record<string, unknown>;
  let tokens: Record<string, string>;
  let passHash: string;
  let encTotp: string;
  let ids: {
    campusA: string;
    deptCse: string;
    deptEce: string;
    studentA: string;
    studentUserA: string;
    cardA: string;
    catMed: string;
    catCrit: string;
    staffUser: string;
    hodCseUser: string;
  };

  beforeAll(async () => {
    passHash = await hashPassword("Password@2026");
    encTotp = await encryptTotpSecret("JBSWY3DPEHPK3PXP", TEST_KEY);
  });

  beforeEach(async () => {
    clearRateLimitForTests();
    sqlite = new DatabaseSync(":memory:");
    applyCoreMigrations(sqlite);
    db = createSqliteD1(sqlite);
    storage = new MemoryStorageAdapter();
    env = {
      ENVIRONMENT: "test",
      APP_ORIGIN: "http://localhost:3000",
      MIN_APP_VERSION: "1.0.0",
      DB: db,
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
    const studentA = uuidv7();
    const cardA = uuidv7();
    const catMed = uuidv7();
    const catCrit = uuidv7();

    sqlite
      .prepare("INSERT INTO campuses (id, code, name) VALUES (?, 'CMA', 'Campus A')")
      .run(campusA);
    sqlite
      .prepare(
        "INSERT INTO departments (id, campus_id, code, name) VALUES (?, ?, 'CSE', 'CSE'), (?, ?, 'ECE', 'ECE')"
      )
      .run(deptCse, campusA, deptEce, campusA);
    sqlite
      .prepare(
        "INSERT INTO sections (id, department_id, batch_year, name) VALUES (?, ?, 2024, 'III-A')"
      )
      .run(secCse, deptCse);
    sqlite
      .prepare(
        "INSERT INTO issue_categories (id, name, severity) VALUES (?, 'Repeated late entry', 'medium'), (?, 'Ragging', 'critical')"
      )
      .run(catMed, catCrit);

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
      { key: "security", role: "security", loginId: "SE01", campusId: campusA, deptId: null },
      { key: "student", role: "student", loginId: "912822104017", campusId: campusA, deptId: null },
    ];

    tokens = {};
    let studentUserA = "";
    let staffUser = "";
    let hodCseUser = "";

    for (const s of roleSeeds) {
      const uid = uuidv7();
      if (s.key === "student") studentUserA = uid;
      if (s.key === "staff") staffUser = uid;
      if (s.key === "hod_cse") hodCseUser = uid;

      const totpVal = TOTP_REQUIRED_ROLES.has(s.role) ? encTotp : null;
      sqlite
        .prepare(
          "INSERT INTO users (id, login_id, name, password_hash, totp_secret_enc, must_change_password, status, created_at) VALUES (?, ?, ?, ?, ?, 0, 'active', ?)"
        )
        .run(uid, s.loginId, s.key, passHash, totpVal, now);
      sqlite
        .prepare(
          "INSERT INTO user_roles (id, user_id, role, campus_id, department_id) VALUES (?, ?, ?, ?, ?)"
        )
        .run(uuidv7(), uid, s.role, s.campusId, s.deptId);

      const raw = generateOpaqueToken();
      const hash = await sha256Hex(raw);
      sqlite
        .prepare(
          "INSERT INTO sessions (token_hash, user_id, device_id, created_at, last_seen_at, expires_at) VALUES (?, ?, 'android-client', ?, ?, ?)"
        )
        .run(hash, uid, now, now, expiresAt);
      tokens[s.key] = raw;
    }

    sqlite
      .prepare(
        "INSERT INTO students (id, user_id, register_no, name, section_id, status) VALUES (?, ?, '912822104017', 'Aravind K', ?, 'active')"
      )
      .run(studentA, studentUserA, secCse);
    sqlite
      .prepare(
        "INSERT INTO id_cards (id, student_id, barcode_value, status, issued_at) VALUES (?, ?, 'BC-001', 'active', ?)"
      )
      .run(cardA, studentA, now);

    ids = {
      campusA,
      deptCse,
      deptEce,
      studentA,
      studentUserA,
      cardA,
      catMed,
      catCrit,
      staffUser,
      hodCseUser,
    };
  });

  it("runs full issue raise -> acknowledge -> reply -> act -> appeal -> decide lifecycle with guard rules & 409", async () => {
    // 1. Staff raises issue
    const raiseRes = await app.request(
      "/api/v1/issues",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.staff}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          studentId: ids.studentA,
          categoryId: ids.catMed,
          description: "Third late arrival this week.",
        }),
      },
      env as never
    );
    expect(raiseRes.status).toBe(201);
    const { data: created } = (await raiseRes.json()) as {
      data: { id: string; version: number };
    };

    // 2. Cross-department HOD (ECE) cannot see CSE student's issue
    const eceGet = await app.request(
      `/api/v1/issues/${created.id}`,
      { headers: { authorization: `Bearer ${tokens.hod_ece}` } },
      env as never
    );
    expect(eceGet.status).toBe(403);

    // 3. Stale version returns 409 ISSUE_CONFLICT
    const staleRes = await app.request(
      `/api/v1/issues/${created.id}/actions`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ action: "acknowledge", version: 99 }),
      },
      env as never
    );
    expect(staleRes.status).toBe(409);

    // 4. CSE HOD acknowledges
    const ackRes = await app.request(
      `/api/v1/issues/${created.id}/actions`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ action: "acknowledge", version: created.version }),
      },
      env as never
    );
    expect(ackRes.status).toBe(200);
    const ackJson = (await ackRes.json()) as { data: { version: number; status: string } };
    expect(ackJson.data.status).toBe("awaiting_response");

    // 5. Student replies
    const replyRes = await app.request(
      `/api/v1/issues/${created.id}/response`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.student}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          version: ackJson.data.version,
          note: "Bus was delayed.",
        }),
      },
      env as never
    );
    expect(replyRes.status).toBe(200);
    const replyJson = (await replyRes.json()) as { data: { version: number } };

    // 6. CSE HOD takes action & closes
    const actRes = await app.request(
      `/api/v1/issues/${created.id}/actions`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "action_taken",
          version: replyJson.data.version,
          note: "Written warning issued.",
        }),
      },
      env as never
    );
    expect(actRes.status).toBe(200);
    const actJson = (await actRes.json()) as { data: { version: number; status: string } };
    expect(actJson.data.status).toBe("closed");

    // 7. Student appeals within 7 days
    const appealRes = await app.request(
      `/api/v1/issues/${created.id}/appeal`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.student}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          version: actJson.data.version,
          note: "Requesting review due to transport strike.",
        }),
      },
      env as never
    );
    expect(appealRes.status).toBe(200);
    const appealJson = (await appealRes.json()) as { data: { version: number } };

    // 8. Campus admin (not the actor) decides appeal
    const decideRes = await app.request(
      `/api/v1/issues/${created.id}/appeal-decision`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.campus_admin}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          version: appealJson.data.version,
          decision: "upheld",
          note: "Warning upheld after verifying gate logs for the week.",
        }),
      },
      env as never
    );
    expect(decideRes.status).toBe(200);

    // 9. Guard rule: HOD who raised an issue cannot close it alone
    const hodRaise = await app.request(
      "/api/v1/issues",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          studentId: ids.studentA,
          categoryId: ids.catMed,
          description: "Raised by HOD directly.",
        }),
      },
      env as never
    );
    const hodIssue = (await hodRaise.json()) as { data: { id: string; version: number } };
    const selfClose = await app.request(
      `/api/v1/issues/${hodIssue.data.id}/actions`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ action: "dismiss", version: hodIssue.data.version }),
      },
      env as never
    );
    expect(selfClose.status).toBe(403);
  });

  it("validates evidence uploads (magic bytes, R2 stream, view audit log)", async () => {
    const raiseRes = await app.request(
      "/api/v1/issues",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.staff}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          studentId: ids.studentA,
          categoryId: ids.catMed,
          description: "Evidence test issue.",
        }),
      },
      env as never
    );
    const { data: issue } = (await raiseRes.json()) as { data: { id: string } };

    // Reject non-image file
    const badFd = new FormData();
    badFd.append("file", new File(["not-an-image"], "bad.txt", { type: "text/plain" }));
    const badUpload = await app.request(
      `/api/v1/issues/${issue.id}/evidence`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${tokens.staff}` },
        body: badFd,
      },
      env as never
    );
    expect(badUpload.status).toBe(422);

    // Accept valid PNG magic bytes
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const goodFd = new FormData();
    goodFd.append("file", new File([pngBytes], "ev.png", { type: "image/png" }));
    const goodUpload = await app.request(
      `/api/v1/issues/${issue.id}/evidence`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${tokens.staff}` },
        body: goodFd,
      },
      env as never
    );
    expect(goodUpload.status).toBe(201);
    const { data: ev } = (await goodUpload.json()) as { data: { id: string } };

    // Stream evidence and verify audit_log view entry
    const streamRes = await app.request(
      `/api/v1/evidence/${ev.id}`,
      { headers: { authorization: `Bearer ${tokens.hod_cse}` } },
      env as never
    );
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get("cache-control")).toBe("no-store");

    const viewLog = sqlite
      .prepare("SELECT action FROM audit_log WHERE action = 'evidence.viewed' AND entity_id = ?")
      .get(ev.id) as { action: string } | undefined;
    expect(viewLog?.action).toBe("evidence.viewed");
  });

  it("handles card holds, duplicate hold 409, 60s temporary pass verification & release", async () => {
    const raiseRes = await app.request(
      "/api/v1/issues",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.staff}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          studentId: ids.studentA,
          categoryId: ids.catMed,
          description: "Card hold test.",
        }),
      },
      env as never
    );
    const { data: issue } = (await raiseRes.json()) as { data: { id: string } };

    const holdRes = await app.request(
      `/api/v1/cards/${ids.cardA}/hold`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          issueId: issue.id,
          reason: "Repeated late entry",
          workingDays: 3,
        }),
      },
      env as never
    );
    expect(holdRes.status).toBe(201);

    // Duplicate open hold returns 409
    const dupHold = await app.request(
      `/api/v1/cards/${ids.cardA}/hold`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          issueId: issue.id,
          reason: "Duplicate",
          workingDays: 2,
        }),
      },
      env as never
    );
    expect(dupHold.status).toBe(409);

    // Student generates 60s pass
    const passRes = await app.request(
      "/api/v1/passes",
      {
        method: "POST",
        headers: { authorization: `Bearer ${tokens.student}` },
      },
      env as never
    );
    expect(passRes.status).toBe(200);
    const { data: passData } = (await passRes.json()) as { data: { token: string } };

    // Security verifies pass
    const verifyRes = await app.request(
      "/api/v1/passes/verify",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.security}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ token: passData.token }),
      },
      env as never
    );
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as {
      data: { valid: boolean; name: string };
    };
    expect(verifyJson.data.valid).toBe(true);
    expect(verifyJson.data.name).toBe("Aravind K");

    // Expired pass returns valid: false
    const expiredToken = await signHmacToken(
      {
        sub: ids.studentA,
        cardId: ids.cardA,
        campusId: ids.campusA,
        iat: Date.now() - 120_000,
        exp: Date.now() - 60_000,
      },
      TEST_KEY
    );
    const expiredVerify = await app.request(
      "/api/v1/passes/verify",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.security}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ token: expiredToken }),
      },
      env as never
    );
    const expiredJson = (await expiredVerify.json()) as {
      data: { valid: boolean; reason: string };
    };
    expect(expiredJson.data.valid).toBe(false);
    expect(expiredJson.data.reason).toBe("Expired");

    // Release card
    const relRes = await app.request(
      `/api/v1/cards/${ids.cardA}/release`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.hod_cse}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ reason: "Released after warning" }),
      },
      env as never
    );
    expect(relRes.status).toBe(200);
  });

  it("processes queue events idempotently and computes working hours/days", async () => {
    const eventId = uuidv7();
    const jobsEnv = { DB: db, ATT_2026: db, STORAGE: storage };
    const first = await processQueueEvent(jobsEnv, {
      id: eventId,
      type: "issue.raised",
      issueId: "iss-1",
      studentUserId: ids.studentUserA,
      raisedBy: ids.staffUser,
    });
    expect(first.processed).toBe(true);

    const dup = await processQueueEvent(jobsEnv, {
      id: eventId,
      type: "issue.raised",
      issueId: "iss-1",
      studentUserId: ids.studentUserA,
      raisedBy: ids.staffUser,
    });
    expect(dup.processed).toBe(false);

    const due24 = addWorkingHours("2026-12-16T04:00:00.000Z", 24);
    expect(new Date(due24).getTime()).toBeGreaterThan(
      new Date("2026-12-16T04:00:00.000Z").getTime()
    );
    const hold3d = addWorkingDays("2026-12-16T04:00:00.000Z", 3);
    expect(new Date(hold3d).getTime()).toBeGreaterThan(
      new Date("2026-12-16T04:00:00.000Z").getTime()
    );

    // C-2: issue.raised notifies HOD in departmentId (and campus_admin if critical)
    const raisedRes = await processQueueEvent(jobsEnv, {
      id: uuidv7(),
      type: "issue.raised",
      issueId: "iss-2",
      departmentId: ids.deptCse,
      campusId: ids.campusA,
      critical: true,
    });
    expect(raisedRes.processed).toBe(true);
    const hodNotif = sqlite
      .prepare("SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND type = 'issue.raised'")
      .get(ids.hodCseUser) as { c: number };
    expect(hodNotif.c).toBe(1);

    // H-5: checkOverdueCardHolds alerts campus_admin once per day
    const issId = uuidv7();
    sqlite
      .prepare(
        "INSERT INTO issues (id, student_id, department_id, category_id, raised_by, description, status, occurred_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'late', 'raised', ?, ?, ?)"
      )
      .run(issId, ids.studentA, ids.deptCse, ids.catMed, ids.staffUser, "2026-12-10T00:00:00Z", "2026-12-10T00:00:00Z", "2026-12-10T00:00:00Z");
    sqlite
      .prepare(
        "INSERT INTO card_custody (id, card_id, issue_id, held_by, held_at, due_at) VALUES (?, ?, ?, ?, '2026-12-10T00:00:00Z', '2026-12-12T00:00:00Z')"
      )
      .run(uuidv7(), ids.cardA, issId, ids.hodCseUser);
    const holdCheck = await checkOverdueCardHolds(jobsEnv, "2026-12-17T00:00:00Z");
    expect(holdCheck.alerted).toBe(1);

    // M-1: GET /cards/held returns cursor-paginated envelope
    const heldList = await app.request(
      "/api/v1/cards/held",
      { headers: { authorization: `Bearer ${tokens.hod_cse}` } },
      env as never
    );
    expect(heldList.status).toBe(200);
    const heldJson = (await heldList.json()) as { data: unknown[]; pagination: { limit: number } };
    expect(heldJson.data.length).toBe(1);
    expect(heldJson.pagination.limit).toBe(20);
  });
});
