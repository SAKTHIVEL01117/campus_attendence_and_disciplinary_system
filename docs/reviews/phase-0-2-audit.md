# Phase 0–2 Audit Report — Campus Attendance and Discipline System

**Date:** 17 December 2026  
**Scope:** Phases 0, 1, and 2 against `docs/architecture.md` (v1.0), `instructions/ui-design-system.md`, `instructions/progress-tracker.md`, `PROGRESS.md`, and `public/designs/`.

---

## 1. Summary

**Verdict: NO-GO for Phase 3.** While `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `wrangler deploy --dry-run` (for `api` and `jobs`) succeed, the root `pnpm test` command **fails** (7 failures in `apps/api` due to parallel `scrypt` timeouts), `apps/web` has no `vinext` build/deploy wiring, and `progress-tracker.md` still has all Phase 1–2 checkboxes unchecked despite `PROGRESS.md` claiming Phase 2 is "Complete & Verified." More importantly, there is a **critical TOTP enforcement bypass** for privileged roles, **broken notification routing** for `issue.raised` / `issue.escalated` in `apps/jobs`, **missing 48h reply timer and overdue card-hold alerts**, **non-atomic issue updates**, and **placeholder/incomplete implementations** in several web dashboards and mobile screens. Critical and High findings should be resolved before starting Phase 3.

---

## 2. Command Results

| Command | Result | Details |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | **Pass** | Exit `0` (371ms, 6 workspace projects). |
| `pnpm lint` | **Pass** (2 warnings) | Exit `0`. Warnings: `apps/web/app/(portal)/master/audit/page.tsx:41` (`@next/next/no-location-assign-relative-destination`), `apps/web/components/ui/DataTable.tsx:41` (`react-hooks/incompatible-library` on `useReactTable`). |
| `pnpm typecheck` | **Pass** | Exit `0` across `packages/db`, `packages/shared`, `apps/jobs`, `apps/api`, `apps/web`. |
| `pnpm test` | **Fail** (7 failed, 7 passed in `apps/api`) | `packages/shared` passed (3/3); `packages/db`, `apps/jobs`, `apps/web` had 0 tests (`--passWithNoTests`). `apps/api` failed 7/14: `crypto.test.ts` timed out (>5000ms on `scrypt`), `phase1.test.ts` (4 failed: 2 `beforeEach` 10000ms hook timeouts, 2 `UNIQUE constraint failed: users.login_id`), `phase2.test.ts` (2 failed: `beforeEach` 10000ms hook timeouts). Running `pnpm --filter @campus/api test` alone passed 14/14 in 43.26s (`scrypt` test took 3901ms). |
| `pnpm build` | **Pass** | Exit `0`. `next build` (Next.js 16.5.1 Turbopack) built 25 routes. |
| `wrangler deploy --dry-run` (`apps/api`, `staging` & `production`) | **Pass** | Exit `0` for both `--env staging` and `--env production` (472.83 KiB / gzip 89.70 KiB). Note: `database_id` values are still `REPLACE_WITH_*` placeholders. |
| `wrangler deploy --dry-run` (`apps/jobs`, `staging` & `production`) | **Pass** | Exit `0` for both `--env staging` and `--env production` (311.51 KiB / gzip 56.24 KiB). Note: `staging` / `production` omit `triggers.crons` and `database_id` values are placeholders. |
| `wrangler deploy --dry-run` (`apps/web`) | **Fail** | Exit `1` — `apps/web/wrangler.jsonc` has no `main` or `assets` entry point and `vinext` is not installed in `apps/web/package.json`. |
| `flutter analyze` / `flutter test` | **Not run** | `flutter` binary is not installed in `PATH`. |
| `pnpm audit` | **Fail** (8 vulnerabilities) | Exit `1`: 2 critical (`tinypool` via `vitest`), 2 high, 4 moderate (devDependency `vitest` / `@vitest/mocker`). |

**Code hygiene counts (`apps/`, `packages/`):**
- `any` (`: any`, `as any`, `<any>`): **0**
- `@ts-ignore` / `@ts-expect-error`: **0**
- `eslint-disable`: **1** (`apps/web/components/issues/EvidenceGallery.tsx:47`)
- `.only` / `.skip`: **0**
- `TODO` / `FIXME`: **0**
- Test coverage: Not configured / not reported.

---

## 3. Completeness Table (Phases 0, 1 & 2)

| Phase | Item / Gate | Status | Evidence |
| --- | --- | --- | --- |
| **0** | Monorepo restructure (`pnpm-workspace.yaml`, `apps/*`, `packages/*`, `docs/`, `.env.example`, `.dev.vars.example`, `docs/architecture.md`) | **Done** | `pnpm-workspace.yaml:1-9`, `docs/architecture.md`, `.env.example`, `.dev.vars.example` |
| **0** | `vinext` compatibility spike & ADR-001 | **Partial** | `docs/adr/001-web-worker-adapter.md` exists, but `vinext` is not in `apps/web/package.json`, `apps/web/next.config.ts:7-14` still has `turbopack.rules`, and `wrangler deploy --dry-run` fails in `apps/web`. |
| **0** | UI Design System foundation (`globals.css`, `layout.tsx`, shell & UI primitives, Part 8 Registry) | **Done** | `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `instructions/ui-design-system.md:536-570` |
| **0** | Cloudflare envs & bindings (`wrangler.jsonc`: `local`, `staging`, `production`, `nodejs_compat`, all 6 bindings) | **Partial** | `apps/api/wrangler.jsonc:1-131` has all 6 bindings; `apps/jobs/wrangler.jsonc:28-78` omits `triggers.crons` in `staging`/`production`; `apps/web/wrangler.jsonc` has no `main`/`assets`. |
| **0** | CI & barcode test harness | **Done** | `.github/workflows/ci.yml:1-40`, `apps/web/app/barcode-test/page.tsx`, `apps/mobile/lib/features/attendance/presentation/barcode_test_screen.dart` |
| **0 Gate** | Quality Gate (`lint`, `typecheck`, `test`, `build`, `dry-run`, staging deploy, physical card scan) | **Partial** | `lint`/`typecheck`/`build` pass; `pnpm test` fails; `web` dry-run fails; staging deploy & physical card scan unchecked in `progress-tracker.md:122-123`. |
| **1** | `public/designs/README.md` mapping mockups to routes | **Missing** | `public/designs/README.md` does not exist. |
| **1** | Missing shared components (`DataTable`, `SeverityBadge`, `StatCard`, `RecentActivityCard`, `ConfirmDialog`, `ReasonDialog`) | **Partial** | `DataTable`, `SeverityBadge`, `StatCard`, `ConfirmDialog`, `ReasonDialog` built; **`RecentActivityCard` is missing** (`apps/web/components/` and `ui-design-system.md` Part 8). |
| **1** | ADR-002 (envelope & pagination), central error handler, request ID, structured logging | **Done** | `docs/adr/002-api-envelope-pagination.md`, `apps/api/src/app.ts:19-70`, `apps/api/src/lib/errors.ts:1-60` |
| **1** | OpenAPI generation from Zod + Dart client generation | **Missing** | No OpenAPI generator or generated Dart client; `apps/mobile/lib/core/api/api_client.dart` is a hand-written `Dio` wrapper. |
| **1** | Core DB (`packages/db`) schema, `CHECK`s, partial unique indexes, `audit_log` triggers | **Done** | `packages/db/migrations/core/0001_initial_core.sql:1-224` matches `architecture.md` §10.1. |
| **1** | `pnpm db:seed` (refuses prod) & `pnpm create-super-admin` (2–3 super admins) | **Partial** | `packages/db/package.json:12` stubs `"seed": "echo ..."`; `apps/api/src/scripts/create-super-admin.ts:29` only prints a SQL comment instead of enforcing 2–3 super admins or setting up TOTP. |
| **1** | Auth & security (`scrypt` N=16384/r=8/p=5, 256-bit SHA-256 sessions, 8h/30d, first-login pw change, Turnstile, rate limit, origin check, TOTP) | **Partial** | `scrypt` & session hashing match, but **TOTP is not enforced** if `totpSecretEnc` is null (`auth/service.ts:136`), rate limit is in-memory `Map` (none on `/auth/totp`), and `originCheck` skips missing `Origin` (`origin.ts:18-21`). |
| **1** | RBAC & Scope (`packages/shared` matrix, `org`, `users`, `students`, `cards`, `audit`) | **Partial** | `permissions.ts` matches §4, but `GET /cards/held` is unpaginated, `POST /org/subjects` skips audit, `GET /audit` duplicates multi-role rows, and `students/import` has N+1 queries + naive `split(",")`. |
| **1** | Web Portals (`/login`, `/master/*`, `/admin/*`) | **Partial** | Routes exist, but `/login` lacks Turnstile & RHF+Zod; `/admin` and `/master` dashboards are simplified stubs vs mockups. |
| **1 Gate** | Unit tests (`scrypt`, TOTP, permission matrix, CSV), Workers-pool API tests (every role vs every endpoint), Design check | **Partial** | `phase1.test.ts` uses `node:sqlite` (not Workers pool) and only tests 7 endpoints in the role matrix; `pnpm test` fails under parallel load. |
| **2** | Issues & State Machine (`packages/shared` + `apps/api`, `version` 409, guard rules, `IssueTimers` Workflow) | **Partial** | State machine & guard rules exist, but `POST /issues/:id/actions` skips `acknowledged` and `action_taken` states and doesn't use `db.batch()`; `IssueTimers.ts` lacks 48h student reply timer and `check-hod-action` notification. |
| **2** | Evidence Uploads (JPEG/PNG ≤5MB, magic bytes, random key, SHA-256, private R2, view logging) | **Done** | `apps/api/src/modules/evidence/routes.ts:18-188` |
| **2** | Card Custody, 60s Temporary Passes & `/gate` | **Partial** | `card_custody` & `POST /passes` + `/passes/verify` exist, but **no overdue card-hold alert job**, `/gate` lacks camera scanner & Recent scans, and no student photo streaming route exists. |
| **2** | Notifications (`apps/jobs` idempotent `processed_events`, generic push, swappable email) | **Partial** | `processed_events` idempotency works, but `processQueueEvent` (`apps/jobs/src/index.ts:68`) drops `issue.raised` & `issue.escalated` because `studentUserId`/`raisedBy` aren't in those payloads. |
| **2** | Web Screens (`/staff/issues*`, `/hod/*`, `/admin/issues`, `/student/{issues,card,profile}`, `/gate`) | **Partial** | All routes built, with several layout/feature gaps vs mockups (see §5). |
| **2** | Mobile Screens (`app_theme.dart`, Inter, `go_router` guards, `dio`, `secure_storage`, `mobile_scanner`, `image_picker`+compress, issue/pass/gate screens) | **Partial** | `app_theme.dart` & `TokenStorage` match; **Inter font not bundled**, `app_router.dart` has no role guards and only 3 routes, `TempPassCardScreen` & `RaiseIssueScreen` are stubs without API calls. |
| **2 Gate** | API tests, Playwright E2E, Design check | **Missing / Partial** | API tests pass only when run alone (not via `node:sqlite` Workers pool); **Playwright E2E does not exist**; design check incomplete. |

---

## 4. Findings

### Critical

**C-1: TOTP requirement bypassed when `totp_secret_enc` is null**  
- **Location:** `apps/api/src/modules/auth/service.ts:136-168`, `apps/api/src/middleware/auth.ts:71-80`  
- **What is wrong:** `login()` only enters the TOTP challenge flow if `TOTP_REQUIRED_ROLES.has(role) && user.totpSecretEnc`. If a `super_admin`, `campus_admin`, or `hod` has not enrolled TOTP yet, `login()` issues a full active session (`totpSetupRequired: true` is only a JSON hint), and `requireAuth` never blocks requests when `!row.totpSecretEnc`.  
- **Why it matters:** Any `super_admin`, `campus_admin`, or `hod` without TOTP enrolled (including newly created accounts) has full API access with password-only authentication, violating `architecture.md` §12.  
- **Smallest fix:** In `requireAuth` (`middleware/auth.ts`), mirror `ALLOWED_ON_PASSWORD_RESET`: if `TOTP_REQUIRED_ROLES.has(role) && !row.totpSecretEnc`, reject all routes except `/api/v1/auth/totp/setup`, `/api/v1/auth/change-password`, `/api/v1/auth/logout`, and `/api/v1/me` with `403 TOTP_SETUP_REQUIRED`.

**C-2: `apps/jobs` drops `issue.raised` and `issue.escalated` notifications**  
- **Location:** `apps/jobs/src/index.ts:68-80`, `apps/api/src/modules/issues/routes.ts:173-179`, `apps/api/src/workflows/IssueTimers.ts:41-45`  
- **What is wrong:** `processQueueEvent()` only builds notification targets from `[payload.studentUserId, payload.raisedBy]`. However, `issue.raised` sends `{ type, issueId, departmentId, campusId, critical }` and `issue.escalated` sends `{ type, issueId, reason }`—neither includes `studentUserId` or `raisedBy`, and `processQueueEvent` never queries `user_roles` to resolve HODs, campus admins, or management.  
- **Why it matters:** HODs are never notified of new issues, and campus admins / management are never notified of critical issues or overdue escalations (`architecture.md` §6.2, §6.3).  
- **Smallest fix:** In `processQueueEvent()`, branch on `payload.type` to query `user_roles` for target user IDs (`hod` in `departmentId` for `issue.raised`; `campus_admin` in `campusId` for `critical` / `issue.escalated`; `management` for action-overdue escalations) before inserting into `notifications` and calling `push`/`email`.

**C-3: `POST /auth/totp` leaks session token in web JSON body and ignores `platform`**  
- **Location:** `apps/api/src/modules/auth/routes.ts:83-88`  
- **What is wrong:** Unlike `POST /auth/login` (lines 49–57), `POST /auth/totp` unconditionally sets the `campus_session` cookie (even for mobile) AND returns `token: result.token` in the JSON body (even for web).  
- **Why it matters:** Exposes the raw 256-bit web session token to JavaScript (XSS risk), defeating `HttpOnly` cookie protection (`architecture.md` §7, §12).  
- **Smallest fix:** Include `platform` in `verifyTotpLogin()`'s return value; only call `setSessionCookie` and omit `token` from JSON when `platform === "web"`, and only return `token` in JSON when `platform !== "web"`.

---

### High

**H-1: `pnpm test` fails at workspace root (7 failures in `apps/api`)**  
- **Location:** `apps/api/src/lib/crypto.test.ts:16`, `apps/api/src/phase1.test.ts:94`, `apps/api/src/phase2.test.ts:111`  
- **What is wrong:** Running `pnpm test` executes all workspaces concurrently; CPU contention causes `scrypt` (`N=16384, r=8, p=5`, ~3.9s solo) to exceed Vitest's 5000ms test timeout and 10000ms `beforeEach` hook timeout, triggering cascading `UNIQUE constraint failed: users.login_id` errors.  
- **Why it matters:** CI (`pnpm test` in `.github/workflows/ci.yml:23`) and local verification fail intermittently/deterministically.  
- **Smallest fix:** Precompute the test password hash once per `describe` block (`beforeAll`) instead of per `beforeEach`, and set `testTimeout: 15000, hookTimeout: 20000` in `apps/api/vitest.config.ts`.

**H-2: `apps/web` has no `vinext` runtime/build wiring and fails `wrangler deploy --dry-run`**  
- **Location:** `apps/web/package.json`, `apps/web/wrangler.jsonc`, `apps/web/app/api/[...path]/route.ts:8-11`  
- **What is wrong:** `vinext` is not installed in `apps/web/package.json`, `apps/web/wrangler.jsonc` lacks `main`/`assets`, and `/api/[...path]/route.ts` fetches `NEXT_PUBLIC_API_ORIGIN` over HTTP instead of using the `API` Cloudflare service binding (`architecture.md` §7).  
- **Why it matters:** `apps/web` cannot deploy to Cloudflare Workers (blocking Phase 0's staging deploy gate).  
- **Smallest fix:** Install and configure `vinext` (or `@opennextjs/cloudflare` per ADR-001) in `apps/web`, add the Worker entry point to `apps/web/wrangler.jsonc`, and route `/api/*` via `env.API.fetch(...)` when the service binding is present.

**H-3: `IssueTimers` Workflow missing 48h student-reply transition and 72h action-overdue notification**  
- **Location:** `apps/api/src/workflows/IssueTimers.ts:49-72`  
- **What is wrong:** (1) There is no 48-hour timer to move `awaiting_response` → `under_review` when a student does not reply (`architecture.md` §6.2). (2) `check-hod-action` increments `escalationLevel` but never sends an `EVENTS` message to notify campus admin / management. (3) `wait-hod-action` sleeps unconditionally even if the issue was already `dismissed` or `closed`.  
- **Why it matters:** Unanswered student issues stay stuck in `awaiting_response`, and overdue HOD actions never alert admins.  
- **Smallest fix:** Stop the workflow early if `row.status` is `dismissed` or `closed`; add a 48h `wait-student-reply` step that transitions `awaiting_response` → `under_review` with an `issue_actions` row; emit `issue.escalated` in `check-hod-action`.

**H-4: Issue mutations are not atomic (`db.batch()`) and skip intermediate states**  
- **Location:** `apps/api/src/modules/issues/routes.ts:376-423, 472-489, 527-544`  
- **What is wrong:** `UPDATE issues` and `INSERT INTO issue_actions` are executed as separate `await` calls instead of `db.batch()` (`architecture.md` §9). Also, `acknowledge` jumps directly from `raised` to `awaiting_response` (never recording `acknowledged` / `notify_student`), and `action_taken` jumps directly to `closed` while allowing `awaiting_response -> closed`.  
- **Why it matters:** A failure between `UPDATE` and `INSERT` leaves the issue status out of sync with its timeline.  
- **Smallest fix:** Combine the conditional `UPDATE issues ... WHERE id = ? AND version = ?` and `INSERT INTO issue_actions ... SELECT ... WHERE id = ? AND version = ?` in `db.batch()` as shown in `architecture.md` §9.

**H-5: No overdue card-hold alert job**  
- **Location:** `apps/jobs/src/index.ts:109-119`, `apps/jobs/wrangler.jsonc:28-78`  
- **What is wrong:** `architecture.md` §6.4 requires "Overdue holds alert the campus admin." `apps/jobs` only runs `exportNightlyAuditLog` on cron, and `apps/jobs/wrangler.jsonc` does not define `triggers.crons` under `env.staging` or `env.production`.  
- **Why it matters:** Held cards past the 3-working-day limit never trigger alerts to campus admins.  
- **Smallest fix:** Add a scheduled check in `apps/jobs` querying `card_custody WHERE released_at IS NULL AND due_at < now` and enqueueing/sending alerts to campus admins, and declare `triggers.crons` in `staging` and `production`.

**H-6: Rate limiting is in-memory only and missing on `POST /auth/totp`**  
- **Location:** `apps/api/src/modules/auth/service.ts:24-54, 180-238`  
- **What is wrong:** `failedAttempts` is a process-local `Map` (ineffective across Cloudflare Worker isolates) and `verifyTotpLogin()` has no rate limit or attempt cap.  
- **Why it matters:** A 6-digit TOTP code can be brute-forced within the 5-minute `challengeToken` window, and password brute-force is not blocked across isolates.  
- **Smallest fix:** Track failed login and TOTP attempts in D1 (or Durable Object / Cloudflare Rate Limiting) and lock/invalidate the `challengeToken` after 5 failed TOTP attempts.

**H-7: `originCheck` allows cookie-authenticated writes when `Origin` header is absent**  
- **Location:** `apps/api/src/middleware/origin.ts:18-25`  
- **What is wrong:** `if (!origin) return next();` permits `POST`/`PATCH`/`PUT`/`DELETE` requests with a `campus_session` cookie if no `Origin` header is sent.  
- **Why it matters:** Weakens CSRF defense on cookie-authenticated writes (`architecture.md` §7, §12).  
- **Smallest fix:** When a `campus_session` cookie is present and no `Bearer` token is used, require `Origin` (or fallback `Referer` origin) to match `APP_ORIGIN` outside `ENVIRONMENT === "test"`.

**H-8: Missing `public/designs/README.md`, `RecentActivityCard`, OpenAPI/Dart codegen, and Playwright E2E**  
- **Location:** `public/designs/`, `apps/web/components/`, `apps/mobile/lib/core/api/api_client.dart`, `apps/web/`  
- **What is wrong:** Four explicit Phase 1–2 deliverables are missing: (1) `public/designs/README.md` (Phase 1); (2) `RecentActivityCard` shared component (Phase 1); (3) OpenAPI generation from Zod + generated Dart client (Phase 1); (4) Playwright E2E suite for raise-to-close, appeal, card hold, and temporary pass (Phase 2 Quality Gate).  
- **Why it matters:** Required quality gates and Phase 1–2 checklists are incomplete.  
- **Smallest fix:** Create `public/designs/README.md`, build `RecentActivityCard`, add OpenAPI + Dart client generation script, and add Playwright E2E specs.

**H-9: API tests do not run in Vitest Workers pool and omit most endpoints from the role matrix**  
- **Location:** `apps/api/src/phase1.test.ts:10-71, 234-314`, `apps/api/src/phase2.test.ts:11-59`  
- **What is wrong:** Tests mock D1 using `node:sqlite` instead of `@cloudflare/vitest-pool-workers`, and `phase1.test.ts` only tests 7 endpoints in the role-vs-endpoint matrix (omitting `POST /org/departments`, `POST /org/sections`, `POST /org/subjects`, `POST/PATCH /users*`, `POST /students*`, `POST/PATCH /cards*`, `GET /audit/export`, and all Phase 2 endpoints).  
- **Why it matters:** Violates `architecture.md` §15 ("Vitest with the Workers pool: Every role against every endpoint").  
- **Smallest fix:** Expand the role-matrix test to cover all Phase 1–2 endpoints and configure `@cloudflare/vitest-pool-workers` for D1/R2/Queues integration tests.

**H-10: `create-super-admin` and `db:seed` scripts incomplete; `totp/setup` can overwrite existing secret**  
- **Location:** `apps/api/src/scripts/create-super-admin.ts:15-36`, `packages/db/package.json:12`, `apps/api/src/modules/auth/routes.ts:91-104`  
- **What is wrong:** `pnpm db:seed` only echoes `"Use apps/api seed script"`; `create-super-admin` prints a SQL comment instead of enforcing 2–3 super admins; `POST /auth/totp/setup` overwrites `totp_secret_enc` immediately without verifying a 6-digit code first.  
- **Why it matters:** Operational scripts don't enforce invariants, and an active session can silently reset TOTP.  
- **Smallest fix:** Wire `db:seed` to `apps/api/src/scripts/seed.ts`, enforce the 2–3 count check in `create-super-admin`, and require a confirmation TOTP code before activating a new TOTP secret.

---

### Medium

**M-1: `GET /cards/held` is unpaginated (`limit(50)`)**  
- **Location:** `apps/api/src/modules/cards/routes.ts:203-238`  
- **What is wrong:** Returns `ok(c, rows)` with a hardcoded `.limit(50)` instead of `okList` with cursor pagination (`ADR-002`).  
- **Why it matters:** Truncates held cards above 50 and breaks the standard list envelope.  
- **Smallest fix:** Accept `CursorQuerySchema` and return `okList(c, items, pagination)`.

**M-2: `POST /cards/:id/hold` does not validate `issueId` scope or existence**  
- **Location:** `apps/api/src/modules/cards/routes.ts:296-306`  
- **What is wrong:** Inserts `parsed.data.issueId` into `card_custody` without verifying that the issue belongs to the same student/campus/department.  
- **Why it matters:** Allows linking a card hold to an unrelated or cross-campus issue.  
- **Smallest fix:** Query `issues` for `parsed.data.issueId` and verify `issue.studentId === card.studentId`.

**M-3: `students/import` has N+1 queries, per-row `scrypt`, and naive CSV splitting**  
- **Location:** `apps/api/src/modules/students/routes.ts:248-250, 340-360`  
- **What is wrong:** `parseCsvLine` uses `line.split(",")` (breaks on quoted commas), and each row runs a `SELECT` + `hashPassword` (`scrypt N=16384`) + `db.batch()`.  
- **Why it matters:** Importing >15–20 students will exceed Workers CPU limits.  
- **Smallest fix:** Use a proper RFC 4180 CSV parser, preload existing `register_no` values in one query, and batch inserts.

**M-4: `GET /audit` duplicates rows for multi-role actors; `POST /org/subjects` missing audit log**  
- **Location:** `apps/api/src/modules/audit/routes.ts:55-56, 94`, `apps/api/src/modules/org/routes.ts:220-227`  
- **What is wrong:** `leftJoin(userRoles, eq(auditLog.actorId, userRoles.userId))` multiplies rows if an actor has multiple roles; `GET /audit/export` lacks CSV formula-injection escaping (`=`, `+`, `-`, `@`); `POST /org/subjects` does not call `writeAuditLog`.  
- **Why it matters:** Skewed audit exports and missing audit trail for subject creation.  
- **Smallest fix:** Filter `campus` scope with an `EXISTS (SELECT 1 FROM user_roles ...)` subquery instead of a join, sanitize CSV cells, and add `writeAuditLog` to `POST /org/subjects`.

**M-5: No `Idempotency-Key` middleware and no student photo streaming endpoint**  
- **Location:** `apps/api/src/app.ts`, `apps/api/src/modules/students/routes.ts:164`, `apps/api/src/modules/passes/routes.ts:132`  
- **What is wrong:** `idempotency_keys` table is unused; `students/lookup` and `passes/verify` return `photoKey`, but there is no API route to stream a student's photo from private R2.  
- **Why it matters:** Mobile writes lack idempotency protection and `/gate` cannot display student photos.  
- **Smallest fix:** Add `Idempotency-Key` middleware for mobile `POST`/`PATCH` routes and add `GET /students/:id/photo` (scoped, streaming from R2 with `Cache-Control: no-store`).

**M-6: Web portal layouts use client-side `useRequireRole`, lack `forbidden.tsx`, and have accessibility/form gaps**  
- **Location:** `apps/web/app/(portal)/admin/layout.tsx:1-47`, `apps/web/app/(auth)/login/page.tsx:194-216`, `apps/web/components/ui/ReasonDialog.tsx:58-65`  
- **What is wrong:** Portal layouts are `"use client"` with `scopeLabel={user.campusId ? "Campus" : "All campuses"}` instead of real campus/dept names; `apps/web/app/forbidden.tsx` is missing; `/login` and `ReasonDialog` lack `htmlFor`/`id` label bindings and `react-hook-form` + Zod; `progress-tracker.md` Screen Map lists `/master/organisation` and `/hod/dashboard` while routes are `/master/org` and `/hod`.  
- **Why it matters:** Screen-reader accessibility, route-name consistency, and scope clarity (`ui-design-system.md` Part 5 & 6).  
- **Smallest fix:** Add `htmlFor`/`id` on form controls, add `apps/web/app/forbidden.tsx`, pass real campus/department names in `/me`, and align route names.

**M-7: Mobile (`apps/mobile`) missing bundled Inter font, `go_router` role guards, and real screen wiring**  
- **Location:** `apps/mobile/pubspec.yaml:28-29`, `apps/mobile/lib/core/router/app_router.dart:6-28`, `apps/mobile/lib/features/cards/presentation/temp_pass_card.dart`, `apps/mobile/lib/features/issues/presentation/raise_issue_screen.dart`  
- **What is wrong:** Inter is declared in `app_theme.dart:109` but not bundled in `pubspec.yaml` `fonts:`; `app_router.dart` has only 3 routes and no `redirect` role guards; `TempPassCardScreen` and `RaiseIssueScreen` are UI stubs with no API calls.  
- **Why it matters:** Offline font fallback breaks typography, routes are unguarded, and Phase 2 mobile flows cannot run end-to-end.  
- **Smallest fix:** Bundle `Inter` TTFs in `apps/mobile/assets/fonts/`, add `redirect` role guards and all Phase 2 routes to `app_router.dart`, and wire `TempPassCardScreen` / `RaiseIssueScreen` to the API client.

---

### Low

**L-1:** `apps/api/src/modules/org/routes.ts:249-260` updates `settings` in a `for` loop instead of `db.batch()`.  
**L-2:** `apps/api/src/modules/auth/routes.ts:32,63,107` and other routes call `await c.req.json()` without catching malformed JSON (`SyntaxError` returns `500` instead of `422`).  
**L-3:** `apps/api/src/lib/crypto.ts:178` compares TOTP codes with `===` instead of `timingSafeEqual`.  
**L-4:** `apps/api/src/phase1.test.ts:10-71` and `apps/api/src/phase2.test.ts:11-59` duplicate `createSqliteD1`.  
**L-5:** `apps/web/app/(portal)/master/audit/page.tsx:41` uses `window.location.assign()` (flagged by ESLint).  
**L-6:** `apps/api/src/modules/students/routes.ts:30,114` and `issues/routes.ts:194,270` inline role checks instead of using `requirePermission()` from `packages/shared`.  
**L-7:** `instructions/progress-tracker.md` still has all Phase 1 and Phase 2 checkboxes unchecked (`- [ ]`), out of sync with `PROGRESS.md`.

---

## 5. Design Differences (Web vs `public/designs/` Mockups)

| Page / Route | Mockup | Key Differences Observed |
| --- | --- | --- |
| `/login` | `Login.png` | Missing Turnstile widget (`Human check` box) between Password and Sign in button; missing `react-hook-form` + Zod; no TOTP enrollment step when `totpSetupRequired` is true. |
| `/admin` | `Campus admin · Dashboard.png` | Built only 4 separate `StatCard`s with `Open issues` and `Held cards` hardcoded to `0`. Missing joined counter strip, `Attendance by department` card, `Issue desk` mini-table, and `Recent activity` card. |
| `/gate` | `Gate.png` | Missing `Open camera` button (`@zxing/browser` camera view) and `Recent scans` card on the right; left `GateResult` has no student photo stream. |
| `/hod/issues/[id]` | `HOD · Issue detail.png` | Compare action panel: API skips `acknowledged` and `action_taken` states; `EvidenceGallery` works via `/api/v1/evidence/:id` (`no-store`). |
| `/master/org` | `Master · Organisation.png` | Route is `/master/org` instead of `/master/organisation` listed in `progress-tracker.md` Screen Map. |
| `/hod` | `HOD · Dashboard.png` | Route is `/hod` (matches `architecture.md` §5) vs `/hod/dashboard` in `progress-tracker.md` Screen Map. |

*(Note: Remaining Phase 1–2 pages—`/master`, `/master/users`, `/master/rules`, `/master/audit`, `/master/settings`, `/admin/students`, `/admin/staff`, `/admin/cards`, `/admin/issues`, `/staff/issues`, `/staff/issues/new`, `/hod/cards`, `/student/issues`, `/student/card`, `/student/profile`—exist as routes and build cleanly, but were not individually pixel-diffed against their PNGs in this pass; see §6.)*

---

## 6. Not Verified

- **Flutter static analysis & tests (`flutter analyze`, `flutter test`):** `flutter` is not installed in the local `PATH`.
- **Playwright E2E tests:** No Playwright test suite or config exists in the repository.
- **Staging deployment & physical ID card scan:** Staging D1 IDs are placeholders (`REPLACE_WITH_*`) and no staging deploy or hardware scan has been run.
- **Pixel-level visual inspection of all 21 Phase 1–2 web pages in a running browser (light & dark):** Only `Login.png`, `Campus admin · Dashboard.png`, `HOD · Issue detail.png`, and `Gate.png` were visually compared against code; the remaining 17 Phase 1–2 pages were not rendered in a live browser.
- **Cloudflare Workers runtime behaviour (`IssueTimers` Workflow, live R2/Queues/D1):** Tested only via `wrangler deploy --dry-run` and `node:sqlite` / in-memory R2 mocks.

---

## 7. Recommended Fix Order

1. **C-1** — Enforce `TOTP_SETUP_REQUIRED` in `requireAuth` (`middleware/auth.ts`).
2. **C-3** — Fix `POST /auth/totp` cookie vs JSON token handling by `platform`.
3. **C-2** — Fix `apps/jobs` `processQueueEvent` to resolve HOD / Campus Admin / Management recipients for `issue.raised` and `issue.escalated`.
4. **H-6 & H-7** — Add D1/DO-backed rate limiting (including `POST /auth/totp`) and tighten `originCheck` when `Origin` is missing on cookie-authenticated writes.
5. **H-3 & H-4** — Use `db.batch()` for atomic issue transitions, align state transitions with §6.2, and add the 48h student reply timer + `check-hod-action` event in `IssueTimers`.
6. **H-5** — Add overdue card-hold alert job in `apps/jobs` and add `triggers.crons` to `staging`/`production` in `apps/jobs/wrangler.jsonc`.
7. **H-1 & H-9** — Fix `pnpm test` timeouts (`beforeAll` password hash + Vitest timeouts) and expand role-matrix tests to all endpoints under `@cloudflare/vitest-pool-workers`.
8. **H-2** — Configure `vinext` (or OpenNext per ADR-001) + service binding proxy in `apps/web` so `wrangler deploy --dry-run` passes.
9. **H-8 & H-10** — Add `public/designs/README.md`, `RecentActivityCard`, OpenAPI/Dart client generation, Playwright E2E, `db:seed` / `create-super-admin` fixes, and TOTP setup confirmation.
10. **Medium & Low items (M-1..M-7, L-1..L-7)** — Paginate `/cards/held`, validate `issueId` on hold, fix CSV import N+1 & audit export deduplication, add `Idempotency-Key` & student photo endpoint, complete `/admin`, `/gate`, and mobile screens, and sync `progress-tracker.md`.
