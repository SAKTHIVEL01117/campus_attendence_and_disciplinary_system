import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { nowUtcIso, TOTP_REQUIRED_ROLES, uuidv7, type Role } from "@campus/shared";
import { MemoryStorageAdapter } from "@campus/storage";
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
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe("Backblaze B2 Storage Integration & Security", () => {
  let sqlite: DatabaseSync;
  let db: D1Database;
  let storage: MemoryStorageAdapter;
  let env: Record<string, unknown>;
  let tokens: Record<string, string>;
  let passHash: string;
  let encTotp: string;
  let issueId: string;
  let studentId: string;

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
    const campusB = uuidv7();
    const deptA = uuidv7();
    const deptB = uuidv7();
    const secA = uuidv7();
    const catId = uuidv7();
    studentId = uuidv7();
    issueId = uuidv7();

    sqlite.prepare("INSERT INTO campuses VALUES (?, 'CMA', 'Campus A'), (?, 'CMB', 'Campus B')").run(campusA, campusB);
    sqlite.prepare("INSERT INTO departments VALUES (?, ?, 'CSE', 'CSE'), (?, ?, 'ECE', 'ECE')").run(deptA, campusA, deptB, campusB);
    sqlite.prepare("INSERT INTO sections VALUES (?, ?, 2024, 'III-A')").run(secA, deptA);
    sqlite.prepare("INSERT INTO issue_categories VALUES (?, 'Dress', 'low')").run(catId);

    const roleSeeds: Array<{ key: string; role: Role; loginId: string; campusId: string | null; deptId: string | null }> = [
      { key: "ca_a", role: "campus_admin", loginId: "CA01", campusId: campusA, deptId: null },
      { key: "ca_b", role: "campus_admin", loginId: "CA02", campusId: campusB, deptId: null },
      { key: "staff_a", role: "staff", loginId: "ST01", campusId: campusA, deptId: deptA },
      { key: "security_a", role: "security", loginId: "SE01", campusId: campusA, deptId: null },
    ];

    tokens = {};
    let staffId = "";
    for (const s of roleSeeds) {
      const uid = uuidv7();
      if (s.key === "staff_a") staffId = uid;
      sqlite.prepare("INSERT INTO users (id, login_id, name, password_hash, totp_secret_enc, must_change_password, status, created_at) VALUES (?, ?, ?, ?, ?, 0, 'active', ?)").run(
        uid, s.loginId, s.key, passHash, TOTP_REQUIRED_ROLES.has(s.role) ? encTotp : null, now
      );
      sqlite.prepare("INSERT INTO user_roles (id, user_id, role, campus_id, department_id) VALUES (?, ?, ?, ?, ?)").run(uuidv7(), uid, s.role, s.campusId, s.deptId);
      const raw = generateOpaqueToken();
      sqlite.prepare("INSERT INTO sessions (token_hash, user_id, device_id, created_at, last_seen_at, expires_at) VALUES (?, ?, 'android-client', ?, ?, ?)").run(
        await sha256Hex(raw), uid, now, now, expiresAt
      );
      tokens[s.key] = raw;
    }

    sqlite.prepare("INSERT INTO students (id, user_id, register_no, name, section_id, status) VALUES (?, NULL, '912801', 'Alice', ?, 'active')").run(studentId, secA);
    sqlite.prepare("INSERT INTO issues (id, student_id, department_id, category_id, raised_by, description, status, escalation_level, version, occurred_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'desc', 'raised', 0, 1, ?, ?, ?)").run(
      issueId, studentId, deptA, catId, staffId, now, now, now
    );
  });

  it("uploads, downloads, signs, rejects unauthorized/invalid/oversized files, and deletes with audit logs", async () => {
    // 1. Valid PNG upload
    const form = new FormData();
    form.append("file", new File([PNG_BYTES], "proof.png", { type: "image/png" }));
    const upRes = await app.request(`/api/v1/issues/${issueId}/evidence`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokens.staff_a}` },
      body: form,
    }, env as never);
    expect(upRes.status).toBe(201);
    const upJson = (await upRes.json()) as { data: { id: string } };
    const evidenceId = upJson.data.id;

    // 2. Authorized download & short-lived signed URL
    const dlRes = await app.request(`/api/v1/evidence/${evidenceId}`, {
      headers: { authorization: `Bearer ${tokens.ca_a}` },
    }, env as never);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("cache-control")).toBe("no-store");

    const signedRes = await app.request(`/api/v1/evidence/${evidenceId}?mode=signed-url`, {
      headers: { authorization: `Bearer ${tokens.ca_a}` },
    }, env as never);
    expect(signedRes.status).toBe(200);
    const signedJson = (await signedRes.json()) as { data: { url: string; expiresInSeconds: number } };
    expect(signedJson.data.expiresInSeconds).toBe(120);
    expect(storage.verifyMemorySignedUrl(signedJson.data.url, Date.now())).toBe(true);

    // 3. Unauthorized cross-campus & security access rejected
    const crossDl = await app.request(`/api/v1/evidence/${evidenceId}`, {
      headers: { authorization: `Bearer ${tokens.ca_b}` },
    }, env as never);
    expect(crossDl.status).toBe(403);

    const secDl = await app.request(`/api/v1/evidence/${evidenceId}`, {
      headers: { authorization: `Bearer ${tokens.security_a}` },
    }, env as never);
    expect(secDl.status).toBe(403);

    // 4. Invalid file type rejected
    const badForm = new FormData();
    badForm.append("file", new File([new TextEncoder().encode("not an image")], "bad.txt", { type: "text/plain" }));
    const badRes = await app.request(`/api/v1/issues/${issueId}/evidence`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokens.staff_a}` },
      body: badForm,
    }, env as never);
    expect(badRes.status).toBe(422);

    // 5. Oversized file (>5 MB) rejected
    const bigBytes = new Uint8Array(5 * 1024 * 1024 + 10);
    bigBytes.set(JPEG_BYTES, 0);
    const bigForm = new FormData();
    bigForm.append("file", new File([bigBytes], "huge.jpg", { type: "image/jpeg" }));
    const bigRes = await app.request(`/api/v1/issues/${issueId}/evidence`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokens.staff_a}` },
      body: bigForm,
    }, env as never);
    expect(bigRes.status).toBe(422);

    // 6. Delete evidence & verify purged + audited
    const delRes = await app.request(`/api/v1/evidence/${evidenceId}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${tokens.ca_a}` },
    }, env as never);
    expect(delRes.status).toBe(200);

    const afterDel = await app.request(`/api/v1/evidence/${evidenceId}`, {
      headers: { authorization: `Bearer ${tokens.ca_a}` },
    }, env as never);
    expect(afterDel.status).toBe(404);

    const auditCount = sqlite.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action IN ('evidence.uploaded', 'evidence.viewed', 'evidence.deleted')").get() as { c: number };
    expect(auditCount.c).toBe(4);
  });

  it("uploads and downloads student photos with UUID keys and fails cleanly when B2 credentials are missing", async () => {
    const photoForm = new FormData();
    photoForm.append("file", new File([JPEG_BYTES], "912801.jpg", { type: "image/jpeg" }));
    const upRes = await app.request(`/api/v1/students/${studentId}/photo`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokens.ca_a}` },
      body: photoForm,
    }, env as never);
    expect(upRes.status).toBe(201);
    const upJson = (await upRes.json()) as { data: { photoKey: string } };
    expect(upJson.data.photoKey).toMatch(/^students\/[0-9a-f-]+\.jpg$/);
    expect(upJson.data.photoKey).not.toContain("912801");

    const dlRes = await app.request(`/api/v1/students/${studentId}/photo`, {
      headers: { authorization: `Bearer ${tokens.security_a}` },
    }, env as never);
    expect(dlRes.status).toBe(200);

    // Missing B2 credentials returns 500 STORAGE_CONFIG_ERROR
    const brokenEnv = { ...env, STORAGE: undefined, B2_ENDPOINT: "", B2_ACCESS_KEY_ID: "" };
    const failForm = new FormData();
    failForm.append("file", new File([JPEG_BYTES], "a.jpg", { type: "image/jpeg" }));
    const failRes = await app.request(`/api/v1/students/${studentId}/photo`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokens.ca_a}` },
      body: failForm,
    }, brokenEnv as never);
    expect(failRes.status).toBe(500);
  });

  it("separates staging and production B2 buckets and removes R2 bindings in wrangler.jsonc", () => {
    const apiCfg = JSON.parse(readFileSync(resolve(import.meta.dirname, "../wrangler.jsonc"), "utf8")) as {
      r2_buckets?: unknown;
      vars: { B2_BUCKET_NAME: string };
      env: { staging: { r2_buckets?: unknown; vars: { B2_BUCKET_NAME: string } }; production: { r2_buckets?: unknown; vars: { B2_BUCKET_NAME: string } } };
    };
    expect(apiCfg.r2_buckets).toBeUndefined();
    expect(apiCfg.env.staging.r2_buckets).toBeUndefined();
    expect(apiCfg.env.production.r2_buckets).toBeUndefined();
    expect(apiCfg.env.staging.vars.B2_BUCKET_NAME).not.toBe(apiCfg.env.production.vars.B2_BUCKET_NAME);
  });
});
