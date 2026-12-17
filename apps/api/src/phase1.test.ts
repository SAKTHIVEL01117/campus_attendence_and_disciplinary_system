import { DatabaseSync } from "node:sqlite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { nowUtcIso, TOTP_REQUIRED_ROLES, uuidv7, type Role } from "@campus/shared";
import { app } from "./app";
import {
  encryptTotpSecret,
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  signHmacToken,
} from "./lib/crypto";
import { clearRateLimitForTests } from "./modules/auth/service";
import { applyCoreMigrations, createSqliteD1 } from "./test-utils";

const TEST_TOTP_KEY =
  "807ae4f8617e27314d377e7aafd32352f0624a95f16d30bf48ad181d4fc77908";

describe("Phase 1 API: RBAC, Scope, Auth, Cards, CSV & Audit Triggers", () => {
  let sqlite: DatabaseSync;
  let db: D1Database;
  let env: Record<string, unknown>;
  let tokens: Record<Role, string>;
  let passHash: string;
  let encTotp: string;
  let ids: {
    campusA: string;
    campusB: string;
    deptACse: string;
    deptBCse: string;
    secA: string;
    secB: string;
    studentA: string;
    studentB: string;
    userB: string;
    dummyUserA: string;
    cardA: string;
  };

  beforeAll(async () => {
    passHash = await hashPassword("Password@2026");
    encTotp = await encryptTotpSecret("JBSWY3DPEHPK3PXP", TEST_TOTP_KEY);
  });

  beforeEach(async () => {
    clearRateLimitForTests();
    sqlite = new DatabaseSync(":memory:");
    applyCoreMigrations(sqlite);
    db = createSqliteD1(sqlite);
    env = {
      ENVIRONMENT: "test",
      APP_ORIGIN: "http://localhost:3000",
      MIN_APP_VERSION: "1.0.0",
      DB: db,
      TOTP_ENCRYPTION_KEY: TEST_TOTP_KEY,
    };

    const now = nowUtcIso();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    const campusA = uuidv7();
    const campusB = uuidv7();
    const deptACse = uuidv7();
    const deptBCse = uuidv7();
    const secA = uuidv7();
    const secB = uuidv7();
    const studentA = uuidv7();
    const studentB = uuidv7();
    const cardA = uuidv7();

    sqlite
      .prepare("INSERT INTO campuses (id, code, name) VALUES (?, ?, ?), (?, ?, ?)")
      .run(campusA, "CMA", "Campus A", campusB, "CMB", "Campus B");
    sqlite
      .prepare(
        "INSERT INTO departments (id, campus_id, code, name) VALUES (?, ?, ?, ?), (?, ?, ?, ?)"
      )
      .run(deptACse, campusA, "CSE", "CSE A", deptBCse, campusB, "CSE", "CSE B");
    sqlite
      .prepare(
        "INSERT INTO sections (id, department_id, batch_year, name) VALUES (?, ?, ?, ?), (?, ?, ?, ?)"
      )
      .run(secA, deptACse, 2024, "III-A", secB, deptBCse, 2024, "III-B");

    const roleSeeds: Array<{
      role: Role;
      loginId: string;
      campusId: string | null;
      deptId: string | null;
    }> = [
      { role: "super_admin", loginId: "SA01", campusId: null, deptId: null },
      { role: "management", loginId: "MG01", campusId: null, deptId: null },
      { role: "campus_admin", loginId: "CA01", campusId: campusA, deptId: null },
      { role: "hod", loginId: "HOD01", campusId: campusA, deptId: deptACse },
      { role: "staff", loginId: "ST01", campusId: campusA, deptId: null },
      { role: "security", loginId: "SE01", campusId: campusA, deptId: null },
      { role: "student", loginId: "912822104017", campusId: campusA, deptId: null },
    ];

    tokens = {} as Record<Role, string>;
    let studentUserA = "";
    for (const seed of roleSeeds) {
      const uid = uuidv7();
      if (seed.role === "student") studentUserA = uid;
      const totpVal = TOTP_REQUIRED_ROLES.has(seed.role) ? encTotp : null;
      sqlite
        .prepare(
          "INSERT INTO users (id, login_id, name, password_hash, totp_secret_enc, must_change_password, status, created_at) VALUES (?, ?, ?, ?, ?, 0, 'active', ?)"
        )
        .run(uid, seed.loginId, seed.role, passHash, totpVal, now);
      sqlite
        .prepare(
          "INSERT INTO user_roles (id, user_id, role, campus_id, department_id) VALUES (?, ?, ?, ?, ?)"
        )
        .run(uuidv7(), uid, seed.role, seed.campusId, seed.deptId);

      const raw = generateOpaqueToken();
      const hash = await sha256Hex(raw);
      sqlite
        .prepare(
          "INSERT INTO sessions (token_hash, user_id, device_id, created_at, last_seen_at, expires_at) VALUES (?, ?, 'android-client', ?, ?, ?)"
        )
        .run(hash, uid, now, now, expiresAt);
      tokens[seed.role] = raw;
    }

    const userB = uuidv7();
    sqlite
      .prepare(
        "INSERT INTO users (id, login_id, name, password_hash, must_change_password, status, created_at) VALUES (?, ?, ?, ?, 0, 'active', ?)"
      )
      .run(userB, "CA02", "Campus B Admin", passHash, now);
    sqlite
      .prepare(
        "INSERT INTO user_roles (id, user_id, role, campus_id, department_id) VALUES (?, ?, ?, ?, ?)"
      )
      .run(uuidv7(), userB, "campus_admin", campusB, null);

    sqlite
      .prepare(
        "INSERT INTO students (id, user_id, register_no, name, section_id, status) VALUES (?, ?, ?, ?, ?, 'active'), (?, NULL, ?, ?, ?, 'active')"
      )
      .run(
        studentA,
        studentUserA,
        "912822104017",
        "Aravind K",
        secA,
        studentB,
        "912822109999",
        "Campus B Student",
        secB
      );

    sqlite
      .prepare(
        "INSERT INTO id_cards (id, student_id, barcode_value, status, issued_at) VALUES (?, ?, ?, 'active', ?)"
      )
      .run(cardA, studentA, "BC-A-001", now);

    const dummyUserA = uuidv7();
    sqlite
      .prepare(
        "INSERT INTO users (id, login_id, name, password_hash, must_change_password, status, created_at) VALUES (?, 'DUMMY_A', 'Dummy A', ?, 0, 'active', ?)"
      )
      .run(dummyUserA, passHash, now);
    sqlite
      .prepare(
        "INSERT INTO user_roles (id, user_id, role, campus_id, department_id) VALUES (?, ?, 'staff', ?, NULL)"
      )
      .run(uuidv7(), dummyUserA, campusA);

    ids = {
      campusA,
      campusB,
      deptACse,
      deptBCse,
      secA,
      secB,
      studentA,
      studentB,
      userB,
      dummyUserA,
      cardA,
    };
  });

  it("tests every role against every Phase 1 endpoint", async () => {
    const matrix: Array<{
      method: string;
      path: string;
      allowed: Role[];
      body?: unknown;
    }> = [
      {
        method: "POST",
        path: "/api/v1/org/campuses",
        allowed: ["super_admin"],
        body: { code: "CMC", name: "Campus C" },
      },
      {
        method: "POST",
        path: "/api/v1/org/departments",
        allowed: ["super_admin"],
        body: {
          campusId: ids.campusA,
          code: "IT",
          name: "Information Technology",
        },
      },
      {
        method: "POST",
        path: "/api/v1/org/sections",
        allowed: ["super_admin", "campus_admin", "hod"],
        body: () => ({
          departmentId: ids.deptACse,
          batchYear: 2025,
          name: `S-${Math.random().toString(36).slice(2, 6)}`,
        }),
      },
      {
        method: "POST",
        path: "/api/v1/org/subjects",
        allowed: ["super_admin", "campus_admin", "hod"],
        body: () => ({
          departmentId: ids.deptACse,
          code: `CS${Math.floor(Math.random() * 900 + 100)}`,
          name: "Algorithms",
        }),
      },
      {
        method: "PATCH",
        path: "/api/v1/org/rules",
        allowed: ["super_admin"],
        body: {
          reason: "Updating threshold per academic council decision",
          settings: { late_after_minutes: "15" },
        },
      },
      {
        method: "GET",
        path: "/api/v1/users",
        allowed: ["super_admin", "campus_admin"],
      },
      {
        method: "POST",
        path: "/api/v1/users",
        allowed: ["super_admin", "campus_admin"],
        body: () => ({
          loginId: `U${Math.random().toString(36).slice(2, 8)}`,
          name: "New Staff",
          password: "StrongPassword@2026",
          role: "staff",
          campusId: ids.campusA,
        }),
      },
      {
        method: "GET",
        path: "/api/v1/students",
        allowed: ["super_admin", "campus_admin", "hod", "staff"],
      },
      {
        method: "GET",
        path: "/api/v1/students/lookup?barcode=BC-A-001",
        allowed: ["super_admin", "campus_admin", "hod", "staff", "security"],
      },
      {
        method: "POST",
        path: "/api/v1/students",
        allowed: ["super_admin", "campus_admin"],
        body: () => ({
          registerNo: `9128${Math.floor(Math.random() * 900000 + 100000)}`,
          name: "Test Student",
          sectionId: ids.secA,
        }),
      },
      {
        method: "PATCH",
        path: `/api/v1/users/${ids.dummyUserA}/status`,
        allowed: ["super_admin", "campus_admin"],
        body: { status: "active" },
      },
      {
        method: "POST",
        path: "/api/v1/students/import",
        allowed: ["super_admin", "campus_admin"],
        body: {
          csv: "register_no,name,department_code,batch_year,section_name\n912822104888,Csv,CSE,2024,III-A",
        },
      },
      {
        method: "GET",
        path: "/api/v1/cards",
        allowed: ["super_admin", "campus_admin"],
      },
      {
        method: "PATCH",
        path: `/api/v1/cards/${ids.cardA}`,
        allowed: ["super_admin", "campus_admin"],
        body: { status: "active" },
      },
      {
        method: "GET",
        path: "/api/v1/audit",
        allowed: ["super_admin", "campus_admin"],
      },
      {
        method: "GET",
        path: "/api/v1/audit/export",
        allowed: ["super_admin", "campus_admin"],
      },
      {
        method: "POST",
        path: `/api/v1/users/${ids.dummyUserA}/revoke-sessions`,
        allowed: ["super_admin", "campus_admin"],
      },
    ];

    const allRoles: Role[] = [
      "super_admin",
      "management",
      "campus_admin",
      "hod",
      "staff",
      "security",
      "student",
    ];

    for (const check of matrix) {
      for (const role of allRoles) {
        const bodyObj =
          typeof check.body === "function" ? check.body() : check.body;
        const res = await app.request(
          check.path,
          {
            method: check.method,
            headers: {
              authorization: `Bearer ${tokens[role]}`,
              "content-type": "application/json",
            },
            body: bodyObj ? JSON.stringify(bodyObj) : undefined,
          },
          env as never
        );
        if (check.allowed.includes(role)) {
          expect(res.status, `${role} -> ${check.method} ${check.path}`).toBeLessThan(300);
        } else {
          expect(res.status, `${role} -> ${check.method} ${check.path}`).toBe(403);
        }
      }
    }
  });

  it("enforces cross-campus scope isolation and security minimal fields", async () => {
    // Campus A admin cannot see Campus B student
    const listRes = await app.request(
      "/api/v1/students",
      { headers: { authorization: `Bearer ${tokens.campus_admin}` } },
      env as never
    );
    const listJson = (await listRes.json()) as {
      data: Array<{ id: string }>;
    };
    expect(listJson.data.some((s) => s.id === ids.studentB)).toBe(false);

    // Campus A admin cannot disable Campus B user
    const disableRes = await app.request(
      `/api/v1/users/${ids.userB}/status`,
      {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${tokens.campus_admin}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "disabled" }),
      },
      env as never
    );
    expect(disableRes.status).toBe(403);

    // Security sees only name, photoKey, cardStatus, valid (no registerNo)
    const secRes = await app.request(
      "/api/v1/students/lookup?barcode=BC-A-001",
      { headers: { authorization: `Bearer ${tokens.security}` } },
      env as never
    );
    const secJson = (await secRes.json()) as { data: Record<string, unknown> };
    expect(secJson.data.name).toBe("Aravind K");
    expect(secJson.data.registerNo).toBeUndefined();
  });

  it("enforces one live card per student (409) and append-only audit_log triggers", async () => {
    const dupCard = await app.request(
      "/api/v1/cards",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.campus_admin}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          studentId: ids.studentA,
          barcodeValue: "BC-A-002",
        }),
      },
      env as never
    );
    expect(dupCard.status).toBe(409);

    sqlite
      .prepare(
        "INSERT INTO audit_log (id, actor_id, action, entity, created_at) VALUES (?, 'actor-1', 'test.event', 'cards', ?)"
      )
      .run(uuidv7(), nowUtcIso());

    expect(() =>
      sqlite.exec("UPDATE audit_log SET action = 'tampered'")
    ).toThrow(/append only/);
    expect(() => sqlite.exec("DELETE FROM audit_log")).toThrow(/append only/);
  });

  it("validates CSV import rows without silently skipping invalid ones", async () => {
    const csv = [
      "register_no,name,department_code,batch_year,section_name,parent_phone",
      "912822104099,Divya S,CSE,2024,III-A,9876543210",
      "912822104017,Duplicate Student,CSE,2024,III-A,",
      "912822104100,Bad Dept,UNKNOWN,2024,III-A,",
    ].join("\n");

    const res = await app.request(
      "/api/v1/students/import",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.campus_admin}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ csv }),
      },
      env as never
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: { imported: number; skippedDuplicates: number; errors: unknown[] };
    };
    expect(json.data.imported).toBe(1);
    expect(json.data.skippedDuplicates).toBe(1);
    expect(json.data.errors.length).toBe(1);
  });

  it("enforces rate limits and session revocation", async () => {
    for (let i = 0; i < 5; i++) {
      const bad = await app.request(
        "/api/v1/auth/login",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            loginId: "ST01",
            password: "WrongPassword",
            platform: "web",
          }),
        },
        env as never
      );
      expect(bad.status).toBe(401);
    }
    const locked = await app.request(
      "/api/v1/auth/login",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          loginId: "ST01",
          password: "Password@2026",
          platform: "web",
        }),
      },
      env as never
    );
    expect(locked.status).toBe(429);

    // Logout revokes session immediately
    await app.request(
      "/api/v1/auth/logout",
      {
        method: "POST",
        headers: { authorization: `Bearer ${tokens.staff}` },
      },
      env as never
    );
    const afterLogout = await app.request(
      "/api/v1/me",
      { headers: { authorization: `Bearer ${tokens.staff}` } },
      env as never
    );
    expect(afterLogout.status).toBe(401);
  });

  it("enforces TOTP_SETUP_REQUIRED, TOTP rate limit, web cookie-only TOTP, and originCheck", async () => {
    const now = nowUtcIso();
    const uid = uuidv7();
    sqlite
      .prepare(
        "INSERT INTO users (id, login_id, name, password_hash, totp_secret_enc, must_change_password, status, created_at) VALUES (?, 'HOD_NOTOTP', 'HOD No Totp', ?, NULL, 0, 'active', ?)"
      )
      .run(uid, passHash, now);
    sqlite
      .prepare(
        "INSERT INTO user_roles (id, user_id, role, campus_id, department_id) VALUES (?, ?, 'hod', ?, ?)"
      )
      .run(uuidv7(), uid, ids.campusA, ids.deptACse);

    const loginRes = await app.request(
      "/api/v1/auth/login",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          loginId: "HOD_NOTOTP",
          password: "Password@2026",
          platform: "android",
        }),
      },
      env as never
    );
    const loginJson = (await loginRes.json()) as {
      data: { token: string; totpSetupRequired: boolean };
    };
    expect(loginJson.data.totpSetupRequired).toBe(true);

    // Blocked from normal API until TOTP is enrolled (C-1)
    const blocked = await app.request(
      "/api/v1/students",
      { headers: { authorization: `Bearer ${loginJson.data.token}` } },
      env as never
    );
    expect(blocked.status).toBe(403);

    // TOTP login rate limit (H-6)
    const challenge = await signHmacToken(
      { sub: uid, platform: "web", exp: Date.now() + 300_000 },
      TEST_TOTP_KEY
    );
    sqlite
      .prepare("UPDATE users SET totp_secret_enc = ? WHERE id = ?")
      .run(encTotp, uid);
    for (let i = 0; i < 5; i++) {
      const badTotp = await app.request(
        "/api/v1/auth/totp",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ challengeToken: challenge, code: "000000" }),
        },
        env as never
      );
      expect(badTotp.status).toBe(401);
    }
    const lockedTotp = await app.request(
      "/api/v1/auth/totp",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ challengeToken: challenge, code: "000000" }),
      },
      env as never
    );
    expect(lockedTotp.status).toBe(429);

    // Origin check rejects cookie-authenticated POST without Origin in non-test env (H-7)
    const prodEnv = { ...env, ENVIRONMENT: "production" };
    const noOrigin = await app.request(
      "/api/v1/org/campuses",
      {
        method: "POST",
        headers: {
          cookie: `campus_session=${tokens.super_admin}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ code: "CMX", name: "X" }),
      },
      prodEnv as never
    );
    expect(noOrigin.status).toBe(403);
  });
});
