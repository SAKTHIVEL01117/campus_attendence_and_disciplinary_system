# Phase 0–4 Full Audit Report — Campus Attendance and Discipline System

**Date:** 18 December 2026  
**Scope:** Phases 0, 1, 2, 3, and 4 against `docs/architecture.md` (v1.0), `instructions/ui-design-system.md`, `instructions/progress-tracker.md`, `PROGRESS.md`, `public/designs/`, `docs/reviews/phase-0-2-audit.md`, and `docs/reviews/phase-3-4-audit.md`.

---

## 1. Summary

**Verdict: NO-GO for Phase 5.** TypeScript `lint`, `typecheck`, `test` (17/17 in `apps/api`, 3/3 in `packages/shared`), `build` (34 Next.js routes), and `wrangler deploy --dry-run` for `apps/api` and `apps/jobs` all pass, and empty-DB SQLite migrations apply cleanly. However, **Phase 5 must not start** until the remaining Critical and High defects are resolved: `GET /reports/attendance` leaks all campuses' attendance to `staff` (`scope === "own"`), `POST /sessions/:id/scans` still lets clients backdate `scannedAt` when `clockSkew` is true, `IssueTimers` Workflow inserts `actorId: "system"` which violates `issue_actions.actor_id REFERENCES users(id)`, `apps/web` still has no `vinext` / OpenNext Worker entry point (`wrangler deploy --dry-run` fails), `pnpm db:seed` crashes locally under Node ESM, mobile `workmanager` sync passes `db: null` so background sync sees an empty queue, and Playwright E2E, OpenAPI-to-Dart codegen, and `flutter` verification are missing.

---

## 2. Command Results

| Command | Result | Details |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | **Pass** | Exit `0` (449ms, 6 workspace projects). |
| `pnpm lint` | **Pass** (1 warning) | Exit `0`. Warning: `apps/web/components/ui/DataTable.tsx:41` (`react-hooks/incompatible-library` on `useReactTable`). |
| `pnpm typecheck` | **Pass** | Exit `0` across `packages/db`, `packages/shared`, `apps/api`, `apps/jobs`, `apps/web`. |
| `pnpm test` | **Pass** | Exit `0`: `packages/shared` (3/3), `apps/api` (6 files, 17/17); `packages/db`, `apps/jobs`, `apps/web` exited `0` with 0 tests (`--passWithNoTests`). |
| `pnpm build` | **Pass** | Exit `0`. `next build` (Next.js 16.5.1 Turbopack) compiled 34 routes. 1 warning: `pnpm-workspace.yaml` in parent folder outside Git repo. |
| `wrangler deploy --dry-run` (`apps/api`, `staging` & `production`) | **Pass** | Exit `0` (536.36 KiB / gzip 100.12 KiB). `database_id`s are `REPLACE_WITH_*` placeholders. |
| `wrangler deploy --dry-run` (`apps/jobs`, `staging` & `production`) | **Pass** | Exit `0` (321.77 KiB / gzip 58.19 KiB), including `triggers.crons`. `database_id`s are placeholders. |
| `wrangler deploy --dry-run` (`apps/web`, `staging`) | **Fail** | Exit `1`: `Missing entry-point to Worker script or to assets directory`. |
| `flutter analyze` / `flutter test` / `integration_test` | **Not run** | `flutter` binary is not installed in `PATH`. |
| Playwright E2E suite | **Not run** | No `playwright.config.ts` or Playwright test suite exists in the repository. |
| `pnpm audit` | **Fail** (8 vulnerabilities) | Exit `1`: 2 critical (`tinypool` <=2.1.0), 2 high (`drizzle-orm` <0.45.2, `zod` <4.6.6), 4 moderate (`esbuild`, `vitest`, `@vitest/mocker`). |
| `pnpm -r outdated` | **Exit 1** | 18 outdated packages (notably `drizzle-orm` 0.41.0 -> 0.45.4, `zod` 3.25.76 -> 4.6.7, `hono` 4.13.27 -> 5.0.3). |
| Empty DB migrations (`0001_initial_core.sql`, `0002_rate_limits.sql`, `0001_initial_attendance.sql`) | **Pass** | Applied cleanly to empty `node:sqlite` DBs (22 + 1 core tables, 3 attendance tables). |
| `pnpm db:seed` (local & `ENVIRONMENT=production`) | **Fail** | Exit `1` (`ERR_MODULE_NOT_FOUND` for `packages/shared/src/ids` under `node --experimental-strip-types`). |

**Code hygiene counts (`apps/`, `packages/`):**
- `any` (`: any`, `as any`, `<any>`): **0**
- `@ts-ignore` / `@ts-expect-error`: **0**
- `eslint-disable`: **3** (`apps/web/app/(portal)/staff/sessions/[id]/page.tsx:296`, `apps/web/components/issues/EvidenceGallery.tsx:47`, `apps/web/components/cards/GateResult.tsx:27`)
- `.only` / `.skip`: **0**
- `TODO` / `FIXME`: **0**
- Test coverage: Not configured / not reported.

---

## 3. Completeness Table (Phases 0–4 & Earlier Audit Carry-Over)

| Phase | Item / Gate | Status | Evidence |
| --- | --- | --- | --- |
| **0** | Monorepo restructure (`pnpm-workspace.yaml`, `apps/*`, `packages/*`, `docs/`, `.env.example`, `.dev.vars.example`) | **Done** | `pnpm-workspace.yaml`, `docs/architecture.md`, `.env.example`, `.dev.vars.example` |
| **0** | `vinext` compatibility spike & ADR-001 | **Partial** | `docs/adr/001-web-worker-adapter.md` exists, but `vinext` is not in `apps/web/package.json` and `wrangler deploy --dry-run` fails in `apps/web`. |
| **0** | UI Design System foundation (`globals.css`, `layout.tsx`, shell & UI primitives, Part 8 Registry) | **Done** | `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `instructions/ui-design-system.md:536-570` |
| **0** | Cloudflare envs & bindings (`wrangler.jsonc`: 3 envs, `nodejs_compat`, all 6 bindings) | **Partial** | `apps/api/wrangler.jsonc` & `apps/jobs/wrangler.jsonc` complete (placeholder IDs); `apps/web/wrangler.jsonc` lacks `main`/`assets`. |
| **0** | CI & barcode test harness | **Partial** | `.github/workflows/ci.yml` runs lint/typecheck/test/build/api+jobs dry-run/flutter, but skips `apps/web` dry-run; barcode harness exists (`/barcode-test`, `barcode_test_screen.dart`). |
| **0 Gate** | Staging deploy & physical card scan by owner | **Not verifiable** | Unchecked in `instructions/progress-tracker.md:122-123`; D1 IDs are placeholders. |
| **1** | `public/designs/README.md` & missing shared components (`DataTable`, `SeverityBadge`, `StatCard`, `RecentActivityCard`, `ConfirmDialog`, `ReasonDialog`) | **Done** | `public/designs/README.md:1-38`, `apps/web/components/dashboard/RecentActivityCard.tsx`, `instructions/ui-design-system.md:538-570`. |
| **1** | ADR-002, central error handler, request ID, structured logging, OpenAPI + Dart client | **Partial** | `docs/adr/002-api-envelope-pagination.md`, `apps/api/src/app.ts:22-73`, `docs/openapi.json` exist; **no Dart client generator** (`apps/mobile/lib/core/api/api_client.dart` is hand-written). |
| **1** | Core DB schema (`§10.1`), `CHECK`s, partial unique indexes, triggers, `db:seed`, `create-super-admin` | **Partial** | `0001_initial_core.sql:1-224` matches §10.1; `pnpm db:seed` fails locally (`ERR_MODULE_NOT_FOUND`). |
| **1** | Auth & security (`scrypt`, 256-bit SHA-256 sessions, 8h/30d, first-login pw change, Turnstile, D1 rate limits, origin check, TOTP) | **Partial** | `crypto.ts`, `auth/service.ts`, `middleware/auth.ts`, `origin.ts` fixed; `/login` lacks Turnstile widget, `POST /auth/totp/confirm` lacks rate limit, no CSP/security headers. |
| **1** | RBAC & Scope (`packages/shared` matrix, `org`, `users`, `students`, `cards`, `audit`) | **Done** | `packages/shared/src/permissions.ts:30-183`, `apps/api/src/modules/{org,users,students,cards,audit}/routes.ts`. |
| **1** | Web Portals (`/login`, `/master/*`, `/admin/*`) | **Partial** | All routes built; zero forms use `react-hook-form` + Zod; `/login` lacks Turnstile; `/admin` & `/master` differ from mockups. |
| **1 Gate** | Unit tests, Workers-pool API tests (every role vs every endpoint), Design check | **Partial** | `apps/api/src/phase1.test.ts` uses `node:sqlite` (not `@cloudflare/vitest-pool-workers`). |
| **2** | Issues & State Machine, `version` `409`, guard rules, `IssueTimers` Workflow | **Partial** | `issues/routes.ts` & `IssueTimers.ts` exist; `IssueTimers.ts:100` uses `actorId: "system"` (FK violation). |
| **2** | Evidence Uploads (JPEG/PNG ≤5MB, magic bytes, random key, SHA-256, R2 stream, view log) | **Done** | `apps/api/src/modules/evidence/routes.ts:18-188`. |
| **2** | Card Custody, 60s Temporary Passes & `/gate` | **Done** | `cards/routes.ts:268-419`, `passes/routes.ts:28-135`, `apps/web/app/gate/page.tsx`. |
| **2** | Notifications (`apps/jobs` idempotent `processed_events`, generic push, email adapter, overdue hold cron) | **Done** | `apps/jobs/src/index.ts:74-204`, `apps/jobs/wrangler.jsonc:54-56,80-82`. |
| **2** | Web Screens (`/staff/issues*`, `/hod/*`, `/admin/issues`, `/student/*`, `/gate`) | **Partial** | All routes built; mockup layout gaps remain (§8). |
| **2** | Mobile Screens (`app_theme.dart`, Inter, `go_router` guards, `dio`, `secure_storage`, `mobile_scanner`, `image_picker`+compress) | **Partial** | `app_theme.dart` & `TokenStorage` match; **Inter font not bundled**, `app_router.dart` missing most role screens. |
| **2 Gate** | API tests, Playwright E2E, Design check | **Partial / Missing** | `phase2.test.ts` passes (in `node:sqlite`); **Playwright E2E missing**. |
| **3** | Timetable & `ATT_2026` schema + conflict check + no cross-DB joins | **Done** | `0001_initial_attendance.sql`, `timetable/routes.ts:118-135`. |
| **3** | `ClassSession` DO + `/sessions/*` | **Partial** | `ClassSession.ts` & `attendance/routes.ts` exist; `scannedAt` clock-skew trust bug (`routes.ts:577-580`), `ATT_2026` hardcoded in 11 places, `/attendance/corrections` unpaginated. |
| **3** | Offline Mobile Scanning (`drift`, `workmanager`, `OfflineBanner`, 24h/logout purge) | **Partial** | `offline_db.dart` & `sync_worker.dart` added, but `sync_worker.dart:14` omits `db:` so background sync is a no-op; `app_router.dart:68` omits `queue:`. |
| **3** | Summaries & Corrections (`apps/jobs` + `apps/api`) | **Done** | `apps/jobs/src/index.ts:225-360`, `attendance/routes.ts:809-960` (self-approval blocked, audited, triggers recalc). |
| **3** | Web Screens (`/staff/*`, `/hod/attendance`, `/student/*`, `/admin/timetable`) | **Partial** | All routes built; `/staff/sessions/[id]` camera `useEffect` restarts on every render; mockup gaps (§8). |
| **3 Gate** | API tests + Flutter `integration_test` + Design check | **Partial** | `phase3.test.ts` passes (`node:sqlite`); `integration_test/offline_sync_test.dart` exists but tests in-memory only (`_db == null`) and `flutter` is not in `PATH`. |
| **4** | Reports & Dashboards (`/hod/reports`, `/admin/reports`, `/management`, `/student`) | **Partial** | `reports/routes.ts` has `academicYear` filter, CSV formula escaping, and `audit_log`; **leaks all campuses to `staff`** (`routes.ts:52-60`). |
| **4** | Optional/Deferred items (SMS, Workers AI) | **Done** | Behind adapters / off by default (`apps/jobs/src/index.ts:58-68`). |
| **4 Gate** | Reports match raw data + Design check | **Partial** | Raw SQL check matches (§7), but API `GET /reports/attendance` has `staff` scope leak and `progress-tracker.md` checkboxes remain unchecked. |

**Earlier Audit Carry-Over (`phase-0-2-audit.md` & `phase-3-4-audit.md`):**
- **Fixed:** Phase 0–2 `C-1` (TOTP enforcement), `C-2` (jobs notification routing), `C-3` (`POST /auth/totp` cookie/JSON), `H-1` (`pnpm test` timeouts), `H-3` (`IssueTimers` 48h/72h), `H-4` (`db.batch()`), `H-5` (overdue card holds + crons), `H-6` (D1 rate limits), `H-7` (`originCheck`), `H-10` (`create-super-admin` & TOTP confirm); Phase 3–4 `C-3` (correction self-approval), `H-1` (timetable conflict), `H-2` (`academicYear` + CSV audit), `H-3` (correction request audit), `H-4` (`integration_test` added).
- **Still Open:** Phase 0–2 `H-2` (`vinext` / `apps/web` dry-run), `H-8` (OpenAPI-to-Dart codegen & Playwright E2E), `H-9` (`@cloudflare/vitest-pool-workers`); Phase 3–4 `C-1` (partially fixed: `sync_worker.dart` & `app_router.dart` still don't pass `OfflineDatabase`/`queue`), `C-2` (`clockSkew` still trusts backdated `scannedAt`), `H-5` (`ATT_2026` still hardcoded in `attendance/routes.ts`).

---

## 4. Endpoint Table

| Method & Path | Role / Permission | Scope Check | Audit Log | Covered by Test |
| --- | --- | --- | --- | --- |
| `GET /api/v1/health` | Public | N/A | No | Yes (`index.test.ts`) |
| `POST /api/v1/auth/login` | Public | N/A | Yes (`auth.login`) | Yes (`phase1.test.ts`) |
| `POST /api/v1/auth/totp` | Challenge token | N/A | Yes (`auth.totp_login`) | Yes (`phase1.test.ts`) |
| `POST /api/v1/auth/totp/setup`, `/confirm` | `requireAuth` | Own user | Yes (`auth.totp_enabled`) | Yes (`phase1.test.ts`) |
| `POST /api/v1/auth/change-password`, `/logout`, `GET /me` | `requireAuth` | Own user | Yes (pw change) | Yes (`phase1.test.ts`) |
| `GET/POST /org/{campuses,departments,sections,subjects,categories,rules}` | `requirePermission` | `all` / `campus` / `dept` | Yes (`org.*`, `rules.updated`) | Partial (`phase1.test.ts`) |
| `GET/POST /users`, `PATCH /users/:id/status`, `POST /users/:id/revoke-sessions` | `manage_users` | `all` / `campus` | Yes (`users.*`) | Partial (`phase1.test.ts`) |
| `GET/POST /students`, `GET /students/lookup`, `POST /students/import`, `GET /students/:id/photo` | `manage_students_cards` / role check | `all` / `campus` / `dept` | Yes (`students.*`) | Yes (`phase1.test.ts`) |
| `GET/POST /cards`, `PATCH /cards/:id`, `GET /cards/held`, `POST /cards/:id/{hold,release}` | `manage_students_cards` / `hold_release_card` | `all` / `campus` / `dept` | Yes (`cards.*`) | Yes (`phase1.test.ts`, `phase2.test.ts`) |
| `GET /audit`, `GET /audit/export` | `view_audit_log` | `all` / `campus` (`EXISTS`) | No (read-only) | Yes (`phase1.test.ts`) |
| `POST /issues`, `GET /issues`, `GET /issues/:id` | `raise_issue` / role check | `all` / `campus` / `dept` / `own` | Yes (`issues.raised`) | Yes (`phase2.test.ts`) |
| `POST /issues/:id/{actions,response,appeal,appeal-decision}` | Role / `decide_appeal` | `getScopedIssue` | Yes (`issues.*`) | Yes (`phase2.test.ts`) |
| `POST /issues/:id/evidence`, `GET /evidence/:id` | `requireAuth` + role/scope | `campus` / `dept` / `own` | Yes (`evidence.uploaded`, `evidence.viewed`) | Yes (`phase2.test.ts`) |
| `POST /passes`, `POST /passes/verify` | `student` / gate+staff+admins | Own held card / campus | No | Yes (`phase2.test.ts`) |
| `GET /notifications`, `PATCH /notifications/:id/read` | `requireAuth` | Own `userId` | No | No |
| `GET/POST /timetable`, `DELETE /timetable/:id` | Role / `manage_timetable` | `campus` / `dept` / `own` | Yes (`timetable.*`) | Yes (`phase3.test.ts`) |
| `GET /sessions/{today,history}`, `POST /sessions`, `GET /sessions/:id/roster`, `POST /sessions/:id/{scans,submit}` | `mark_attendance` / owner | `staffUserId === user.id` | Yes (`attendance.submitted`) | Yes (`phase3.test.ts`) |
| `GET/POST /attendance/corrections`, `PATCH /attendance/corrections/:id` | `mark_attendance` / `correct_attendance` | `campus` / `dept` / `own` | Yes (`attendance.correction_*`) | Yes (`phase3.test.ts`) |
| `GET /attendance/{me,department}` | `student` / `hod` | Own / `dept` | No | Partial (`phase3.test.ts`) |
| `GET /reports/attendance` | `view_reports` | **Broken for `staff` (`own`)** | Yes (`reports.attendance_exported` on CSV) | Partial (`phase4.test.ts`) |
| `GET /reports/discipline` | `view_reports` | `all` / `campus` / `dept` / `own` | No | Yes (`phase4.test.ts`) |

---

## 5. Findings

### Critical

**C-1: `GET /reports/attendance` leaks all campuses' attendance to `staff`**  
- **Location:** `apps/api/src/modules/reports/routes.ts:51-60`  
- **What is wrong:** `staff` has `view_reports: "own"` in `PERMISSION_MATRIX` (`packages/shared/src/permissions.ts:154`). However, `GET /reports/attendance` only filters `scope === "campus"`, `scope === "dept"`, and `scope === "own" && actor.role === "student"`. When `actor.role === "staff"` (`scope === "own"`), no `WHERE` scope filter is added, returning **both campuses'** student attendance summaries (and CSV export).  
- **Why it matters:** Cross-campus and cross-department student data leak (IDOR / broken access control).  
- **Smallest fix:** In `GET /reports/attendance`, if `scope === "own" && actor.role === "staff"`, filter `attendanceSummary` to subjects/students taught by `actor.id` via `timetable_slots`, or return `403` if `staff` should only view session history.

**C-2: `POST /sessions/:id/scans` still trusts backdated client `scannedAt` when `clockSkew` is true**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:577-580`  
- **What is wrong:** `decisionMs = scan.method !== "manual" && clockSkew && clientMs <= serverNowMs ? clientMs : serverNowMs`. Any client sending a `scannedAt` more than 5 minutes in the past sets `clockSkew = true` and causes the server to use `clientMs` for `present` vs `late` classification.  
- **Why it matters:** Allows bypassing the late-entry rule using a modified client timestamp (`architecture.md` §6.1).  
- **Smallest fix:** Always use `serverNowMs` (`Date.now()`) for `computedStatus` on online scans, and only record `clockSkew: true` / `scan.scannedAt` as metadata for HOD review.

**C-3: `IssueTimers` Workflow inserts `actorId: "system"`, violating `issue_actions.actor_id` foreign key**  
- **Location:** `apps/api/src/workflows/IssueTimers.ts:97-104`, `packages/db/migrations/core/0001_initial_core.sql:150`  
- **What is wrong:** `check-student-reply` inserts into `issue_actions` with `actorId: "system"`, but `issue_actions.actor_id` has `REFERENCES users(id)` and no `"system"` user exists in `users`.  
- **Why it matters:** When the 48-hour student reply timer fires in D1, the `db.batch()` will fail with `FOREIGN KEY constraint failed`, leaving unanswered issues stuck in `awaiting_response`.  
- **Smallest fix:** Either make `issue_actions.actor_id` nullable for system transitions or seed/upsert a disabled system user (`id = 'system'`) in migrations.

**C-4: Mobile background sync (`workmanager`) and router `ScannerScreen` pass `db: null` / `queue: null`**  
- **Location:** `apps/mobile/lib/core/sync/sync_worker.dart:14`, `apps/mobile/lib/core/router/app_router.dart:68`, `apps/mobile/lib/core/sync/offline_queue.dart:48-50`  
- **What is wrong:** `callbackDispatcher` instantiates `OfflineScanQueue(ApiClient(TokenStorage()))` without `db: OfflineDatabase(...)`, so `hydrateFromDb()` returns immediately (`if (db == null) return;`). Similarly, `app_router.dart` constructs `ScannerScreen(sessionId: ...)` without `queue`, falling back to an in-memory counter.  
- **Why it matters:** Offline scans are never synced in the background after app kill, and scans entered via the routed `ScannerScreen` are lost on restart (`architecture.md` §8).  
- **Smallest fix:** Provide a shared `OfflineDatabase` instance to both `ScannerScreen` (via Riverpod provider) and `callbackDispatcher` in `sync_worker.dart`.

---

### High

**H-1: `apps/web` has no `vinext` / OpenNext Worker entry point and fails `wrangler deploy --dry-run`**  
- **Location:** `apps/web/package.json`, `apps/web/wrangler.jsonc`, `apps/web/app/api/[...path]/route.ts`, `.github/workflows/ci.yml:25-26`  
- **What is wrong:** Neither `vinext` nor `@opennextjs/cloudflare` is installed in `apps/web/package.json`, `apps/web/wrangler.jsonc` lacks `main`/`assets`, `/api/[...path]/route.ts` does not use `env.API.fetch()`, and CI omits `apps/web` dry-run.  
- **Why it matters:** `apps/web` cannot deploy to Cloudflare Workers.  
- **Smallest fix:** Install and wire `vinext` (or `@opennextjs/cloudflare` per ADR-001) in `apps/web`, add the entry point to `wrangler.jsonc`, and add `apps/web` dry-run to `ci.yml`.

**H-2: `pnpm db:seed` fails locally (`ERR_MODULE_NOT_FOUND`)**  
- **Location:** `packages/db/package.json:13`, `packages/shared/src/index.ts`  
- **What is wrong:** `pnpm db:seed` runs `node --experimental-strip-types ../../apps/api/src/scripts/seed.ts`, which fails immediately because `packages/shared/src/index.ts` uses extensionless ESM imports (`./ids`) that Node's native TS runner cannot resolve.  
- **Why it matters:** Local database seeding is broken.  
- **Smallest fix:** Run `seed.ts` with `tsx` (or add `.ts`/build `packages/shared` with `tsc`).

**H-3: Missing Playwright E2E suite and OpenAPI-to-Dart generated client**  
- **Location:** `apps/web/`, `apps/mobile/lib/core/api/api_client.dart`, `apps/api/src/scripts/generate-openapi.ts`  
- **What is wrong:** No Playwright config or E2E specs exist for Phase 2's required gate ("raise-to-close, appeal, card hold & temporary pass"), and `api_client.dart` is hand-written rather than generated from `docs/openapi.json` (which also lacks request/response schemas).  
- **Why it matters:** Required Phase 1–2 deliverables and quality gates remain unmet.  
- **Smallest fix:** Add Playwright E2E tests for the core flows and wire an OpenAPI-to-Dart generator from Zod schemas.

**H-4: API tests use `node:sqlite` instead of `@cloudflare/vitest-pool-workers` and skip `notifications` routes**  
- **Location:** `apps/api/src/phase1.test.ts`, `apps/api/src/phase2.test.ts`, `apps/api/src/phase3.test.ts`, `apps/api/src/phase4.test.ts`  
- **What is wrong:** Tests mock D1/R2/DO in `node:sqlite` rather than `@cloudflare/vitest-pool-workers` (`architecture.md` §15), and `GET /notifications` / `PATCH /notifications/:id/read` have no test coverage.  
- **Why it matters:** Workers-specific runtime behavior (DO storage, R2 streams, Workflows) is untested.  
- **Smallest fix:** Add a `@cloudflare/vitest-pool-workers` integration config and add `notifications` route tests.

**H-5: `ATT_2026` binding hardcoded in 11 places in `apps/api/src/modules/attendance/routes.ts`**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:107,173,261,322,706,712,717,769,880,925,932,938`  
- **What is wrong:** Despite `getAttendanceD1(env, academicYear)` existing in `apps/api/src/lib/attendance-db.ts`, almost every query and `batch()` in `attendance/routes.ts` accesses `c.env.ATT_2026` directly.  
- **Why it matters:** Breaks `ATT_2027` yearly rollover (`architecture.md` §9, §16).  
- **Smallest fix:** Replace all `c.env.ATT_2026` references with `getAttendanceD1(c.env, academicYear)`.

**H-6: Web forms do not use `react-hook-form` + Zod, and `/login` lacks Turnstile**  
- **Location:** `apps/web/app/(auth)/login/page.tsx`, `apps/web/app/**`  
- **What is wrong:** `react-hook-form` and `@hookform/resolvers` are installed in `apps/web/package.json` but unused (`0` occurrences of `useForm`/`zodResolver`), and `/login` has no Turnstile widget (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` is unused).  
- **Why it matters:** Violates `architecture.md` §7, §12 and `ui-design-system.md` Part 6.  
- **Smallest fix:** Wire Turnstile on `/login` when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set and migrate forms to `react-hook-form` + `zodResolver`.

**H-7: Mobile missing bundled `Inter` font and most role-portal screens**  
- **Location:** `apps/mobile/pubspec.yaml:28-29`, `apps/mobile/lib/core/router/app_router.dart:43-78`  
- **What is wrong:** `Inter` is not bundled in `assets/fonts/` or declared in `pubspec.yaml`, and `app_router.dart` only has 5 routes (missing Student Dashboard/Attendance/Issues/Profile, Staff Today/History/Issues, HOD Dashboard/Detail/Cards/Attendance, Admin Dashboard/Cards/Issues).  
- **Why it matters:** Offline typography falls back to system font, and most screens marked **M** in `architecture.md` §5 do not exist in Flutter.  
- **Smallest fix:** Bundle `Inter` TTFs in `apps/mobile/assets/fonts/` and implement the remaining **M** routes.

---

### Medium

**M-1: `GET /attendance/corrections` is unpaginated (`limit(50)`)**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:758-807`  
- **What is wrong:** Returns `ok(c, rows)` with `.limit(50)` instead of `okList` with cursor pagination (`ADR-002`).  
- **Why it matters:** Truncates corrections above 50 and breaks the standard list envelope.  
- **Smallest fix:** Accept `CursorQuerySchema` and return `okList(c, items, pagination)`.

**M-2: `POST /sessions/:id/scans` rate limiter (`scanRateBuckets`) is an in-memory `Map`**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:50`  
- **What is wrong:** Uses a process-local `Map` instead of D1/Cloudflare Rate Limiting.  
- **Why it matters:** Ineffective across Worker isolates.  
- **Smallest fix:** Move rate limiting to Cloudflare Rate Limiting binding or D1 `rate_limits`.

**M-3: `POST /auth/totp/confirm` has no rate limiting**  
- **Location:** `apps/api/src/modules/auth/routes.ts:127-149`  
- **What is wrong:** Unlike `POST /auth/totp`, `confirmTotpSetup` does not call `checkRateLimit`/`recordFailure`.  
- **Why it matters:** Allows brute-forcing the 6-digit confirmation code within the 10-minute `setupToken` window.  
- **Smallest fix:** Track failed attempts on `totp-confirm:${user.id}` in `rate_limits`.

**M-4: Missing HTTP security headers / CSP in `apps/api` and `apps/web`**  
- **Location:** `apps/api/src/app.ts`, `apps/web/next.config.ts`  
- **What is wrong:** No `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, or `Referrer-Policy` headers are set.  
- **Why it matters:** Weakens defense-in-depth against XSS and clickjacking (`architecture.md` §12).  
- **Smallest fix:** Add security header middleware in `apps/api/src/app.ts` and `headers()` in `apps/web/next.config.ts`.

**M-5: `staff/sessions/[id]/page.tsx` camera `useEffect` restarts on every render**  
- **Location:** `apps/web/app/(portal)/staff/sessions/[id]/page.tsx:149`  
- **What is wrong:** `[cameraOpen, scanMutation]` in `useEffect` dependencies tears down and restarts `BrowserMultiFormatReader` whenever `scanMutation` state changes.  
- **Why it matters:** Causes camera flicker and dropped frames during active scanning.  
- **Smallest fix:** Store `scanMutation.mutate` in a `useRef` and depend only on `[cameraOpen]`.

**M-6: `apps/web/app/forbidden.tsx` is missing, and Phase 1–4 web pages diverge from mockups**  
- **Location:** `apps/web/app/`, see §8 below.  
- **What is wrong:** `architecture.md` §7 lists `apps/web/app/forbidden.tsx`, which is missing; several portal pages omit mockup tables/strips (see §8).  
- **Why it matters:** Fails Design Reference Rule and §7 structure.  
- **Smallest fix:** Add `forbidden.tsx` and align page layouts with `public/designs/`.

**M-7: `POST /issues` allows `hod` to raise issues for other departments on the same campus**  
- **Location:** `apps/api/src/modules/issues/routes.ts:112`  
- **What is wrong:** Only checks `actor.campusId !== student.campusId`, whereas `architecture.md` §4 lists `HOD` scope as `Dept` for `Raise issue`.  
- **Why it matters:** Minor scope mismatch with §4 matrix.  
- **Smallest fix:** Enforce `actor.role === "hod" && actor.departmentId !== student.departmentId` -> `403` (or update §4 if HODs may report campus-wide).

---

### Low

**L-1:** `apps/api/src/modules/reports/routes.ts:262` returns ISO-week data under the key `byDay` instead of `byWeek`.  
**L-2:** `apps/api/src/modules/audit/routes.ts:81-129` (`GET /audit/export`) does not log the export itself to `audit_log` and only runs `sanitizeCsvCell` on `reason` (not `id`/`entityId`).  
**L-3:** `apps/api/src/modules/reports/routes.ts:27` and `audit/routes.ts:77` escape `=`, `+`, `-`, `@` in CSV cells; also prefixing `\t` and `\r` hardens against tab/CR formula injection.  
**L-4:** `apps/web/components/ui/DataTable.tsx:41` triggers 1 ESLint warning (`react-hooks/incompatible-library`).  
**L-5:** `instructions/progress-tracker.md` still has all Phase 1–4 checkboxes unchecked (`- [ ]`), and `PROGRESS.md` stops at Phase 2.  
**L-6:** `apps/api/src/modules/auth/routes.ts` / `apps/api/src/app.ts` lack `Strict-Transport-Security` and `Cache-Control: no-store` on `/api/v1/me` and `/auth/*` responses.

---

## 6. End-to-End Flow Results

1. **Login with TOTP -> create student -> link card:** Works end-to-end in `phase1.test.ts`; breaks in web UI where `/login` lacks Turnstile (`H-6`) and `react-hook-form` + Zod.
2. **Raise issue with evidence -> HOD acknowledges -> student replies -> action -> close -> appeal:** Works end-to-end in `phase2.test.ts`; breaks if the 48h `IssueTimers` Workflow fires (`C-3`: `actorId: "system"` FK failure), and has no Playwright E2E (`H-3`).
3. **Card hold -> temporary pass -> gate scan -> release:** Works end-to-end in `phase2.test.ts` and `/gate` web UI; mobile `TempPassCardScreen` is not wired into a full student portal (`H-7`).
4. **Timetable slot -> live session -> offline scans -> sync -> submit -> summary -> report figure -> correction -> updated figure:** Works in `phase3.test.ts` + `phase4.test.ts`; breaks on mobile background sync (`C-4`: `sync_worker.dart` passes `db: null`), `clockSkew` backdating (`C-2`), and `staff` report scope leak (`C-1`).

---

## 7. Report-Versus-Raw Check

Executed a standalone `node:sqlite` verification script (`scratch/report-vs-raw.cjs`) against `0001_initial_core.sql`, `0002_rate_limits.sql`, and `0001_initial_attendance.sql` with Campus A (`st1` present, `st2` late in submitted `cs1`; `st1` absent in open `cs2`) and Campus B (`st3` absent in submitted `cs3`), plus 3 issues (`iss1` raised, `iss2` closed+escalated in CMA; `iss3` under_review in CMB):
- **Raw `attendance` (submitted only):** `st1/sub1 -> held: 1, attended: 1`; `st2/sub1 -> held: 1, attended: 1`; `st3/sub2 -> held: 1, attended: 0`.
- **`attendance_summary` campus aggregation (`2026-27`):** `CMA -> held: 2, attended: 2` (100%); `CMB -> held: 1, attended: 0` (0%).
- **Campus `issues` aggregation:** `CMA -> total: 2, open: 1, escalated: 1`; `CMB -> total: 1, open: 1, escalated: 0`.
- **Result:** Exact match in SQL; however, `GET /reports/attendance` has a critical scope leak for `staff` (**C-1**).

---

## 8. Design Differences (Web vs `public/designs/` Mockups)

| Route | Mockup | Key Differences Observed |
| --- | --- | --- |
| `/login` | `Login.png` | Missing Turnstile widget (`Human check`); not using `react-hook-form` + Zod. |
| `/admin` | `Campus admin · Dashboard.png` | Uses 4 `StatCard`s (page-scoped counts) instead of joined counter strip + `Attendance by department` card. |
| `/staff` | `Staff · Today.png` | Uses 2-col cards instead of 4-column joined counter strip + `Classes` table + `Pending` + `Recent activity`. |
| `/staff/sessions/[id]` | `Staff · Scan attendance.png` | Camera `useEffect` restarts on mutation state change (**M-5**); missing `Live list` pills layout. |
| `/staff/attendance` | `Staff · History.png` | Missing 4-stat counter strip and `Recent activity` card. |
| `/hod/attendance` | `HOD · Attendance.png` | Missing 4-stat counter strip, month/section/subject filter dropdowns, and `Recent activity`. |
| `/student` | `Student · Dashboard.png` | Missing `ID card` status card and `Recent activity` card. |
| `/student/attendance` | `Student · Attendance.png` | Missing 4-stat counter strip, `Recent records` table, and `Recent activity`. |
| `/admin/timetable` | `Admin · Timetable.png` | Flat table + inline form instead of 7-period (`P1..P7`) x `MON..SAT` weekly grid. |
| `/hod/reports` | `HOD · Reports.png` | Missing 4-stat counter strip (`Issues`, `Repeat cases`, `Avg close`, `Appeals`), `CATEGORY` + `STATUS` columns, and `Recent activity`. |
| `/admin/reports` | `Admin · Reports.png` | Missing 4-stat counter strip, `OPEN ISSUES` & `HELD CARDS` columns, and `Recent activity`. |
| `/management` | `Management · Dashboard.png` | Missing `Read only` badge, `Appeals`/`Held cards` stats, and side-by-side `AttendanceBar` table. |

---

## 9. Not Verified

- **`flutter analyze`, `flutter test`, and `apps/mobile/integration_test`:** `flutter` is not installed in `PATH`.
- **Playwright E2E suite:** No Playwright suite exists in the repository.
- **Staging deployment & physical ID card scan:** D1 IDs in `wrangler.jsonc` are `REPLACE_WITH_*` placeholders; no live Cloudflare deployment or hardware scan was performed.
- **Live Cloudflare Workers runtime (`IssueTimers` Workflow, `ClassSession` DO under concurrent load, live D1/R2):** Tested only via `wrangler deploy --dry-run` and `node:sqlite` mocks.
- **Live browser rendering (light & dark themes, WCAG contrast, keyboard navigation):** Verified via `next build` and source inspection only.

---

## 10. Phase 5 Readiness Notes (Observations Only)

- **Period-start hot spots:** `POST /sessions/:id/scans` runs sequential `coreDb` queries per scan (`id_cards`, `students`, `settings`, `timetable_slots`) plus `CLASS_SESSION` DO `fetch` and `ATT_2026` `INSERT`. Under 6,000 students / ~100 simultaneous classes, caching the section roster in `ClassSession` DO on `/init` and batching `INSERT`s will be needed to stay under 500 ms p95 in `k6`.
- **Session `lastSeenAt` write amplification:** `requireAuth` (`apps/api/src/middleware/auth.ts:111-114`) executes `UPDATE sessions SET last_seen_at = ...` on **every** authenticated `GET` and `POST`, creating heavy D1 write load during period-start bursts.
- **`ATT_2027` rollover:** Blocked by **H-5** (11 hardcoded `c.env.ATT_2026` references in `attendance/routes.ts`).
- **Minimum app version:** `GET /api/v1/health` already returns `minAppVersion`, but mobile `ApiClient` does not check it yet.

---

## 11. Recommended Fix Order

1. **C-1** — Fix `GET /reports/attendance` scope leak for `staff` (`scope === "own"`).
2. **C-2** — Use server time (`Date.now()`) for `present`/`late` classification in `POST /sessions/:id/scans`.
3. **C-3** — Fix `IssueTimers.ts` `actorId: "system"` foreign key violation.
4. **C-4** — Pass `OfflineDatabase` in `sync_worker.dart` and `OfflineScanQueue` in `app_router.dart`.
5. **H-1 & H-2** — Configure `vinext` (or OpenNext) in `apps/web` for `wrangler deploy --dry-run` and fix `pnpm db:seed`.
6. **H-5** — Replace all hardcoded `c.env.ATT_2026` calls in `attendance/routes.ts` with `getAttendanceD1()`.
7. **H-3, H-4, H-6, H-7** — Add Playwright E2E, OpenAPI-to-Dart codegen, Workers-pool tests, Turnstile + RHF/Zod on `/login`, and mobile `Inter` font + remaining **M** screens.
8. **Medium & Low (`M-1`..`M-7`, `L-1`..`L-6`)** — Paginate `/attendance/corrections`, add security headers, fix camera `useEffect`, align mockups, and update `progress-tracker.md`.
