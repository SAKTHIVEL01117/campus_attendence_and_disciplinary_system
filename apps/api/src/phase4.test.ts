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
import { applyCoreMigrations, createSqliteD1 } from "./test-utils";

const TEST_KEY =
  "807ae4f8617e27314d377e7aafd32352f0624a95f16d30bf48ad181d4fc77908";

describe("Phase 4: Summary-Backed Reports, CSV Export & Management Read-Only Scope", () => {
  let sqlite: DatabaseSync;
  let db: D1Database;
  let env: Record<string, unknown>;
  let tokens: Record<string, string>;
  let passHash: string;
  let encTotp: string;

  beforeAll(async () => {
    passHash = await hashPassword("Password@2026");
    encTotp = await encryptTotpSecret("JBSWY3DPEHPK3PXP", TEST_KEY);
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
      TOTP_ENCRYPTION_KEY: TEST_KEY,
    };

    const now = nowUtcIso();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    const campusA = uuidv7();
    const campusB = uuidv7();
    const deptACse = uuidv7();
    const deptBCse = uuidv7();
    const secA = uuidv7();
    const secB = uuidv7();
    const subA = uuidv7();
    const subB = uuidv7();
    const catMed = uuidv7();

    sqlite
      .prepare("INSERT INTO campuses (id, code, name) VALUES (?, 'CMA', 'Campus A'), (?, 'CMB', 'Campus B')")
      .run(campusA, campusB);
    sqlite
      .prepare("INSERT INTO departments (id, campus_id, code, name) VALUES (?, ?, 'CSE', 'CSE A'), (?, ?, 'CSE', 'CSE B')")
      .run(deptACse, campusA, deptBCse, campusB);
    sqlite
      .prepare("INSERT INTO sections (id, department_id, batch_year, name) VALUES (?, ?, 2024, 'III-A'), (?, ?, 2024, 'III-B')")
      .run(secA, deptACse, secB, deptBCse);
    sqlite
      .prepare("INSERT INTO subjects (id, department_id, code, name) VALUES (?, ?, 'CS301', 'Algo'), (?, ?, 'CS302', 'OS')")
      .run(subA, deptACse, subB, deptBCse);
    sqlite
      .prepare("INSERT INTO issue_categories (id, name, severity) VALUES (?, 'Late', 'medium')")
      .run(catMed);

    const roleSeeds: Array<{
      key: string;
      role: Role;
      loginId: string;
      campusId: string | null;
      deptId: string | null;
    }> = [
      { key: "management", role: "management", loginId: "MG01", campusId: null, deptId: null },
      { key: "campus_admin_a", role: "campus_admin", loginId: "CA01", campusId: campusA, deptId: null },
      { key: "hod_a", role: "hod", loginId: "HOD01", campusId: campusA, deptId: deptACse },
      { key: "staff_a", role: "staff", loginId: "ST01", campusId: campusA, deptId: deptACse },
      { key: "security", role: "security", loginId: "SE01", campusId: campusA, deptId: null },
    ];

    tokens = {};
    let reporterId = "";
    for (const s of roleSeeds) {
      const uid = uuidv7();
      if (s.key === "hod_a") reporterId = uid;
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

    const stuA = uuidv7();
    const stuB = uuidv7();
    sqlite
      .prepare(
        "INSERT INTO students (id, user_id, register_no, name, section_id, status) VALUES (?, NULL, '912801', 'Student A', ?, 'active'), (?, NULL, '912802', 'Student B', ?, 'active')"
      )
      .run(stuA, secA, stuB, secB);

    sqlite
      .prepare(
        "INSERT INTO attendance_summary (student_id, subject_id, academic_year, held, attended) VALUES (?, ?, '2026-27', 10, 9), (?, ?, '2026-27', 10, 6)"
      )
      .run(stuA, subA, stuB, subB);

    sqlite
      .prepare(
        "INSERT INTO issues (id, student_id, department_id, category_id, raised_by, description, status, escalation_level, occurred_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'Late 1', 'raised', 0, ?, ?, ?), (?, ?, ?, ?, ?, 'Late 2', 'closed', 1, ?, ?, ?), (?, ?, ?, ?, ?, 'Campus B issue', 'raised', 0, ?, ?, ?)"
      )
      .run(
        uuidv7(), stuA, deptACse, catMed, reporterId, now, now, now,
        uuidv7(), stuA, deptACse, catMed, reporterId, now, now, now,
        uuidv7(), stuB, deptBCse, catMed, reporterId, now, now, now
      );
  });

  it("matches summary/issue counts per scope, exports CSV, and keeps management read-only", async () => {
    // Management sees both campuses
    const mgmtAtt = await app.request(
      "/api/v1/reports/attendance",
      { headers: { authorization: `Bearer ${tokens.management}` } },
      env as never
    );
    expect(mgmtAtt.status).toBe(200);
    const mgmtAttJson = (await mgmtAtt.json()) as {
      data: { campuses: Array<{ campusCode: string; pct: number }> };
    };
    expect(mgmtAttJson.data.campuses.length).toBe(2);

    const mgmtDisc = await app.request(
      "/api/v1/reports/discipline",
      { headers: { authorization: `Bearer ${tokens.management}` } },
      env as never
    );
    const mgmtDiscJson = (await mgmtDisc.json()) as {
      data: {
        total: number;
        repeatCases: Array<{ count: number }>;
        byDay: Array<{ label: string }>;
      };
    };
    expect(mgmtDiscJson.data.total).toBe(3);
    expect(mgmtDiscJson.data.repeatCases[0]!.count).toBe(2);
    expect(mgmtDiscJson.data.byDay[0]!.label).toMatch(/^\d{4}-W\d{2}$/);

    // Campus A admin sees only Campus A
    const caAtt = await app.request(
      "/api/v1/reports/attendance",
      { headers: { authorization: `Bearer ${tokens.campus_admin_a}` } },
      env as never
    );
    const caAttJson = (await caAtt.json()) as {
      data: { campuses: Array<{ campusCode: string; pct: number }> };
    };
    expect(caAttJson.data.campuses.length).toBe(1);
    expect(caAttJson.data.campuses[0]!.campusCode).toBe("CMA");
    expect(caAttJson.data.campuses[0]!.pct).toBe(90);

    // CSV export
    const csvRes = await app.request(
      "/api/v1/reports/attendance?format=csv",
      { headers: { authorization: `Bearer ${tokens.campus_admin_a}` } },
      env as never
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const exportAudit = sqlite
      .prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'reports.attendance_exported'")
      .get() as { c: number };
    expect(exportAudit.c).toBe(1);

    // Management cannot write
    const mgmtWrite = await app.request(
      "/api/v1/org/campuses",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokens.management}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ code: "CMC", name: "Campus C" }),
      },
      env as never
    );
    expect(mgmtWrite.status).toBe(403);

    // Security cannot view reports
    const secRep = await app.request(
      "/api/v1/reports/attendance",
      { headers: { authorization: `Bearer ${tokens.security}` } },
      env as never
    );
    expect(secRep.status).toBe(403);

    // Staff with no assigned timetable slots cannot read other students' attendance
    const staffRep = await app.request(
      "/api/v1/reports/attendance",
      { headers: { authorization: `Bearer ${tokens.staff_a}` } },
      env as never
    );
    expect(staffRep.status).toBe(200);
    const staffRepJson = (await staffRep.json()) as {
      data: { totalRows: number; campuses: unknown[] };
    };
    expect(staffRepJson.data.totalRows).toBe(0);
    expect(staffRepJson.data.campuses.length).toBe(0);
  });
});
