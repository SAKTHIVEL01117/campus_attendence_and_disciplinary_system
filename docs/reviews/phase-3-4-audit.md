# Phase 3–4 Audit Report — Campus Attendance and Discipline System

**Date:** 17 December 2026  
**Scope:** Phases 3 and 4 against `docs/architecture.md` (v1.0), `instructions/ui-design-system.md`, `instructions/progress-tracker.md`, `PROGRESS.md`, `public/designs/`, and `docs/reviews/phase-0-2-audit.md`.

---

## 1. Summary

**Verdict: NO-GO for Phase 5.** All TypeScript/Node build, lint, typecheck, and Vitest suites pass (`pnpm test`: 17/17 in `apps/api` + 3/3 in `packages/shared`) with zero regressions in Phases 0–2, and `wrangler deploy --dry-run` succeeds for `apps/api` and `apps/jobs`. However, **Flutter offline persistence (`drift` + `workmanager`) and `integration_test` are not implemented** (the mobile queue is in-memory only and loses scans on restart), **client `scannedAt` is trusted for `present`/`late` classification**, **corrections allow self-approval and omit `audit_log` on request**, **CSV report exports are not audited or bounded**, **staff/section timetable conflicts are unchecked**, and **several Phase 3–4 web screens diverge from their `public/designs/` mockups**. Resolve Critical and High findings before Phase 5 hardening and `k6` load testing.

---

## 2. Command Results

| Command | Result | Details |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | **Pass** | Exit `0` (96ms, 6 workspace projects). |
| `pnpm typecheck` | **Pass** | Exit `0` across `packages/db`, `packages/shared`, `apps/api`, `apps/jobs`, `apps/web`. |
| `pnpm lint` | **Pass** (1 warning) | Exit `0`. Warning: `apps/web/components/ui/DataTable.tsx:41` (`react-hooks/incompatible-library` on `useReactTable`). |
| `pnpm test` | **Pass** | Exit `0`: `packages/shared` (3/3), `apps/api` (6 files, 17/17 in 4.14s); `packages/db`, `apps/jobs`, `apps/web` (0 tests, `--passWithNoTests`). **Phases 0–2 regression:** all 15 Phase 0–2 tests still pass; no Phase 0–2 tests were deleted or relaxed. |
| `pnpm build` | **Pass** | Exit `0`. `next build` (Next.js 16.5.1 Turbopack) compiled and generated all 34 routes. |
| `wrangler deploy --dry-run` (`apps/api`, `staging` & `production`) | **Pass** | Exit `0` (533.04 KiB / gzip 99.18 KiB) with `CLASS_SESSION`, `ISSUE_TIMERS`, `EVENTS`, `DB`, `ATT_2026`, `FILES`. |
| `wrangler deploy --dry-run` (`apps/jobs`, `staging` & `production`) | **Pass** | Exit `0` (321.52 KiB / gzip 58.13 KiB). |
| `flutter analyze` / `flutter test` / `integration_test` | **Not run** | `flutter` binary is not installed in `PATH`; no `apps/mobile/integration_test/` directory exists. |

**Code hygiene counts (`apps/`, `packages/`):**
- `any` (`: any`, `as any`, `<any>`): **0**
- `@ts-ignore` / `@ts-expect-error`: **0**
- `eslint-disable`: **2** (`apps/web/components/cards/GateResult.tsx:27`, `apps/web/components/issues/EvidenceGallery.tsx:47`)
- `.only` / `.skip` / `TODO` / `FIXME`: **0**
- Hard-coded `75`: Only used as fallback (`?? 75`) when `attendance_threshold_pct` is absent from `settings` (`apps/api/src/modules/reports/routes.ts:76`, `apps/api/src/modules/attendance/routes.ts:945,995`, `apps/web/`).

---

## 3. Completeness Table (Phases 3 & 4)

| Phase | Item / Gate | Status | Evidence |
| --- | --- | --- | --- |
| **3** | `ATT_2026` schema & committed SQL migration (`class_sessions`, `attendance`, `attendance_corrections`) | **Done** | `packages/db/migrations/attendance/0001_initial_attendance.sql:1-39`, `packages/db/src/schema/attendance.ts:1-59` |
| **3** | `timetable` module + `/admin/timetable` weekly 7-period grid + no cross-DB joins | **Partial** | `apps/api/src/modules/timetable/routes.ts` & `apps/web/app/(portal)/admin/timetable/page.tsx` exist; **no conflict check** on overlapping staff/section slots, and web page uses a flat table instead of a 7-period weekly grid. |
| **3** | `ClassSession` DO + `/sessions/today`, `/sessions`, `/roster`, `/scans`, `/submit` | **Partial** | `apps/api/src/durable/ClassSession.ts` & `apps/api/src/modules/attendance/routes.ts` exist; **client `scannedAt` used for `late` decision**, DO `clientScanIds` unbounded, no rate limit on scan/sync. |
| **3** | Offline mobile (`drift` queue, `workmanager`, `OfflineBanner`, 24h/logout purge, conflicts) | **Partial** | `apps/mobile/lib/core/sync/offline_queue.dart` is **in-memory only (not `drift`)**, **`workmanager` is not wired**, and `ScannerScreen` is not connected to `OfflineScanQueue`. |
| **3** | Summary recalculation job + nightly repair cron + corrections | **Partial** | `apps/jobs/src/index.ts:154-273` & `attendance/routes.ts:750-880`; **requester can self-approve own correction**, `POST /attendance/corrections` skips `audit_log`. |
| **3** | Web screens (`/staff`, `/staff/sessions/[id]`, `/staff/attendance`, `/hod/attendance`, `/student`, `/student/attendance`, `/admin/timetable`) | **Partial** | All 7 routes built; missing camera/photo card on `/staff/sessions/[id]`, correction form on `/staff/attendance`, and layout parity with mockups (see §6). |
| **3 Gate** | API tests + Flutter `integration_test` + Design check | **Partial / Missing** | `apps/api/src/phase3.test.ts` passes (in `node:sqlite`, not Workers pool); **Flutter `integration_test` is missing**. |
| **4** | `/hod/reports`, `/admin/reports`, `/management`, `/student` breakdown | **Partial** | All routes & `reportsRoutes` built; `GET /reports/attendance?format=csv` skips `audit_log` and has no row limit; `byDay` groups by day instead of ISO week; mockup layout gaps (see §6). |
| **4** | Optional/deferred items (SMS, Workers AI) behind adapters | **Done** | Not wired into production paths (`apps/jobs/src/index.ts` has `noopEmail`/`noopPush` only). |
| **4 Gate** | Report figures match raw data + Design check | **Partial** | Report-vs-raw check passes (§5), but `GET /reports/attendance` does not filter by `academic_year`. |

**Open Critical/High findings carried over from `docs/reviews/phase-0-2-audit.md`:**
- `H-2`: `vinext` (or OpenNext) is still not installed/configured in `apps/web` (`wrangler deploy --dry-run` for `apps/web` still fails).
- `H-8`: Playwright E2E suite and OpenAPI-to-Dart generated client (`apps/mobile/lib/core/api/api_client.dart`) are still missing.
- `H-9`: API tests still run on `node:sqlite` rather than `@cloudflare/vitest-pool-workers`.
- *(Note: `C-1`, `C-2`, `C-3`, `H-1`, `H-3`, `H-4`, `H-5`, `H-6`, `H-7`, `H-10` from the Phase 0–2 audit were verified fixed.)*

---

## 4. Findings

### Critical

**C-1: Mobile offline scan queue is in-memory only (not `drift` SQLite) and `workmanager` is unwired**  
- **Location:** `apps/mobile/lib/core/sync/offline_queue.dart:38-41`, `apps/mobile/lib/features/attendance/presentation/scanner_screen.dart:16-30`  
- **What is wrong:** `OfflineScanQueue` stores `_queue`, `_rosters`, and `_rosterCachedAt` in Dart `List`/`Map` fields instead of `drift` SQLite tables; `workmanager` is declared in `pubspec.yaml:21` but never imported or registered; and `ScannerScreen._recordCode` only increments a local `_unsyncedCount` integer without calling `OfflineScanQueue.enqueue`.  
- **Why it matters:** Any app restart, OS background kill, or crash **permanently loses offline attendance scans**, violating `architecture.md` §8 and §17 ("A real class is recorded offline and synced").  
- **Smallest fix:** Define `drift` tables (`pending_scans`, `cached_rosters`) in `apps/mobile/lib/core/sync/offline_db.dart`, back `OfflineScanQueue` with `drift`, register a `workmanager` periodic/one-off sync task, and wire `ScannerScreen` to `OfflineScanQueue`.

**C-2: `POST /sessions/:id/scans` trusts client `scannedAt` to decide `present` vs `late`**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:547-557`  
- **What is wrong:** `computedStatus` compares `scan.scannedAt ?? nowUtcIso()` against `slot.startTime + lateMinutes`. A client (or modified request) can send a backdated `scannedAt` to mark late arrivals as `present`.  
- **Why it matters:** Violates the rule that server time is the source of truth for decisions (`architecture.md` §6.1).  
- **Smallest fix:** For online scans (when `clockSkew` is false or `scannedAt` is omitted), use server `Date.now()`; only use `scan.scannedAt` when `method !== 'manual'` and flag/audit large clock skew for HOD review.

**C-3: Correction requester can approve their own correction**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:800-880`  
- **What is wrong:** `PATCH /attendance/corrections/:id` checks `scope` (`campus`/`dept`), but never checks `corr.requestedBy === actor.id`. An HOD who teaches a class and requests a correction on their own session can immediately approve it themselves.  
- **Why it matters:** Breaks separation of duties / guard rules (`architecture.md` §4) and allows unilateral post-submit attendance alteration.  
- **Smallest fix:** Reject with `403 CANNOT_APPROVE_OWN_CORRECTION` when `corr.requestedBy === actor.id` (unless `actor.role === "super_admin"` with audit reason).

---

### High

**H-1: `POST /timetable` does not check for staff or section schedule conflicts**  
- **Location:** `apps/api/src/modules/timetable/routes.ts:95-130`  
- **What is wrong:** Inserts a `timetable_slots` row without checking if the same `staffUserId` or `sectionId` already has an overlapping `weekday` + `startTime < existing.endTime && endTime > existing.startTime`.  
- **Why it matters:** Allows double-booking a staff member or section into two classes at the same time.  
- **Smallest fix:** Query `timetableSlots` for `weekday` where `(staffUserId = ? OR sectionId = ?)` and `startTime < endTime AND endTime > startTime`, returning `409 SCHEDULE_CONFLICT` if any overlap exists.

**H-2: `GET /reports/attendance` does not filter by `academicYear`, and CSV export skips `audit_log` and has no row limit**  
- **Location:** `apps/api/src/modules/reports/routes.ts:48-100`, `apps/jobs/src/index.ts:210-250`  
- **What is wrong:** (1) `GET /reports/attendance` queries all rows in `attendance_summary` without filtering by `academicYear` (so multi-year data would be summed together), and `repairAttendanceSummary` in `apps/jobs` aggregates all `ATT_2026` sessions into a single hardcoded `"2026-27"` key. (2) `GET /reports/attendance?format=csv` does not write to `audit_log` and has no `.limit(...)` or streaming cap.  
- **Why it matters:** Multi-year report corruption, unbounded D1 query memory usage, and missing audit trail on bulk student data export.  
- **Smallest fix:** Accept optional `academicYear` query param (default current academic year) in `GET /reports/attendance`, add `.limit(5000)` on CSV export, and call `writeAuditLog` with `action: "reports.attendance_exported"`.

**H-3: `POST /attendance/corrections` does not write to `audit_log`**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:760-795`  
- **What is wrong:** Creating a correction request inserts into `attendance_corrections` without calling `writeAuditLog`.  
- **Why it matters:** Incomplete audit trail for post-submit attendance change requests.  
- **Smallest fix:** Call `writeAuditLog(coreDb, { actorId: user.id, action: "attendance.correction_requested", entity: "attendance_corrections", entityId: id, reason: parsed.data.reason })`.

**H-4: Missing `apps/mobile/integration_test/` suite**  
- **Location:** `apps/mobile/`  
- **What is wrong:** No `integration_test/` directory or test file exists for the required Phase 3 Quality Gate ("offline scan → reconnect → sync → duplicate sync no-op → submitted-session conflict").  
- **Why it matters:** Phase 3 mobile quality gate cannot be verified.  
- **Smallest fix:** Add `apps/mobile/integration_test/offline_sync_test.dart` testing `OfflineScanQueue` with mocked `Dio` responses for sync, duplicate no-op, and `409 SESSION_SUBMITTED`.

**H-5: `ATT_2026` binding name is hard-coded in `apps/api` and `apps/jobs`**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:102, 160, 224, ...`, `apps/jobs/src/index.ts:159, 214`  
- **What is wrong:** Every attendance route and job directly accesses `c.env.ATT_2026` / `env.ATT_2026` instead of a helper `getAttendanceDb(env, academicYear)` that resolves the configured year binding.  
- **Why it matters:** Rolling over to `ATT_2027` requires editing dozens of call sites instead of updating one binding resolver.  
- **Smallest fix:** Add `getAttendanceD1(env, academicYear?)` in `apps/api/src/lib/attendance-db.ts` and `apps/jobs/src/index.ts` that maps `academicYear` to the configured D1 binding.

---

### Medium

**M-1: `POST /sessions/:id/scans` has no rate limiting**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:360`  
- **What is wrong:** No rate limit is applied to `/sessions/:id/scans` (unlike `/auth/login` and `/auth/totp`).  
- **Why it matters:** A misbehaving offline sync loop could hammer the Worker and DO.  
- **Smallest fix:** Add per-user/session rate limiting or `Retry-After` handling on excessive scan batch frequency.

**M-2: `GET /reports/discipline` groups `byDay` instead of ISO week (`byWeek`)**  
- **Location:** `apps/api/src/modules/reports/routes.ts:177-180`  
- **What is wrong:** `const weekKey = r.createdAt.slice(0, 10);` groups by calendar day, whereas `HOD · Reports.png` and the spec specify "issues per week" (`W46..W51`).  
- **Why it matters:** Chart granularity does not match the mockup/spec.  
- **Smallest fix:** Compute ISO week label (`YYYY-Www`) from `r.createdAt`.

**M-3: `ClassSession` DO `clientScanIds` array is unbounded and has no alarm cleanup**  
- **Location:** `apps/api/src/durable/ClassSession.ts:4-8, 30-55`  
- **What is wrong:** `clientScanIds` is stored as a `string[]` (O(N) `.includes()`) with no size cap or `alarm()` cleanup after session submission.  
- **Why it matters:** Long-lived DO storage isn't reclaimed after the class ends.  
- **Smallest fix:** Schedule `this.ctx.storage.setAlarm(Date.now() + 24 * 60 * 60 * 1000)` on `/submit` to purge DO storage once D1 holds the final state.

**M-4: `apps/web` Phase 3–4 pages diverge from `public/designs/` mockups (see §6)**  
- **Location:** `apps/web/app/(portal)/staff/sessions/[id]/page.tsx`, `staff/attendance/page.tsx`, `admin/timetable/page.tsx`, `hod/attendance/page.tsx`, `student/page.tsx`, `student/attendance/page.tsx`, `hod/reports/page.tsx`, `admin/reports/page.tsx`, `management/page.tsx`  
- **What is wrong:** Several mockup sections/widgets are missing: camera view + `StudentPhotoCard` on `/staff/sessions/[id]`, correction request form on `/staff/attendance`, 7-period × Mon–Sat grid on `/admin/timetable`, `Class view` + filters on `/hod/attendance`, `ID card` card + `Recent records` on `/student`, and `Department comparison` / `Campus A vs Campus B` tables on reports/management.  
- **Why it matters:** Fails the Design Reference Rule in `progress-tracker.md`.  
- **Smallest fix:** Add `@zxing/browser` + `StudentPhotoCard` to `/staff/sessions/[id]`, add the `Request correction` form to `/staff/attendance`, and align the remaining grids/tables with their mockups.

**M-5: `GET /sessions/:id/roster` allows `super_admin` to read any session; `students` lookup in `scans` does not filter `students.status = 'active'`**  
- **Location:** `apps/api/src/modules/attendance/routes.ts:314, 434-540`  
- **What is wrong:** `students` lookup on `barcode` / `temp_pass` / `manual` does not check `students.status === "active"`, so a `left` or `graduated` student with an unrevoked card could be scanned.  
- **Why it matters:** Inactive students should not be marked present.  
- **Smallest fix:** Add `eq(students.status, "active")` to the student lookup queries in `/sessions/:id/scans`.

---

### Low

**L-1:** `apps/web/app/(portal)/staff/sessions/[id]/page.tsx:89` reads `typeof navigator !== "undefined" && !navigator.onLine` during render without subscribing to `online`/`offline` window events (`useSyncExternalStore`).  
**L-2:** `apps/api/src/modules/attendance/routes.ts:703` (`POST /sessions/:id/submit`) records `headcount` in `audit_log` reason text, but does not return `headcount` vs `markedCount` mismatch warning if they differ.  
**L-3:** `instructions/progress-tracker.md` still has Phase 3 and Phase 4 checkboxes unchecked (`- [ ]`).

---

## 5. Report-Versus-Raw Check

Executed an in-memory SQLite verification script against `packages/db/migrations/core/0001_initial_core.sql` and `packages/db/migrations/attendance/0001_initial_attendance.sql` with Campus A (`st1`, `present`) and Campus B (`st2`, `absent`) `submitted` sessions:
- **Raw `attendance` query** (`COUNT(*)` and `SUM(status IN ('present','late','on_duty'))` grouped by `subject_id, student_id`): `sub1/st1 -> held: 1, attended: 1`; `sub2/st2 -> held: 1, attended: 0`.
- **`attendance_summary` campus aggregation**: `CMA -> held: 1, attended: 1` (100%); `CMB -> held: 1, attended: 0` (0%).
- **Result:** Exact match for single-year data; however, as noted in **H-2**, `GET /reports/attendance` must filter by `academic_year` once multiple academic years exist in `attendance_summary`.

---

## 6. Design Differences (Phase 3–4 Web vs `public/designs/` Mockups)

| Route | Mockup | Key Differences Observed |
| --- | --- | --- |
| `/staff` | `Staff · Today.png` | Missing 4-column joined counter strip (`Classes`, `Submitted`, `Unsynced`, `Pending tasks`), `Pending` side card, and `Recent activity` card; uses 2-col cards instead of `Classes` table. |
| `/staff/sessions/[id]` | `Staff · Scan attendance.png` | Missing dark `@zxing/browser` live camera box, `StudentPhotoCard` (`Photo`, name, register no, `✓ Marked present`), `Live list` pills, and `Mark manually` button/modal. |
| `/staff/attendance` | `Staff · History.png` | Missing 4-stat counter strip, `Request correction` right-hand form (`Student`, `New status`, `Reason`, `Send to HOD`), and `Recent activity` card. |
| `/hod/attendance` | `HOD · Attendance.png` | Missing 4-stat counter strip, month/section/subject filter dropdowns, `Class view` section averages table, and `Recent activity`; adds `Pending correction requests` card instead. |
| `/student` | `Student · Dashboard.png` | Missing `ID card` status card (`Held · release 18 Dec`) and `Recent activity` card; `By subject` uses stacked bars instead of 3-column table. |
| `/student/attendance` | `Student · Attendance.png` | Missing 4-stat counter strip (`Overall`, `Classes held`, `Absent`, `Late`), `Recent records` right-hand table, and `Recent activity` card. |
| `/admin/timetable` | `Admin · Timetable.png` | Uses a flat `Weekly slots` table + inline form instead of the 7-period (`P1..P7`) × `MON..SAT` weekly grid, 4-stat counter strip, `Allocate staff` button, and `Recent activity`. |
| `/hod/reports` | `HOD · Reports.png` | Missing 4-stat counter strip (`Issues`, `Repeat cases`, `Avg close`, `Appeals`), ISO-week grouping (`W46..W51`), `CATEGORY` + `STATUS` columns in `Repeat cases`, and `Recent activity`. |
| `/admin/reports` | `Admin · Reports.png` | Missing 4-stat counter strip (`Avg attendance`, `Best`, `Lowest`, `Open issues`), `OPEN ISSUES` & `HELD CARDS` columns in `Department comparison`, and `Recent activity`. |
| `/management` | `Management · Dashboard.png` | Missing `Read only` badge, `Appeals` / `Held cards` stats, side-by-side `Campus A` vs `Campus B` `AttendanceBar` table, and `Recent activity`. |

---

## 7. Not Verified

- **`flutter analyze`, `flutter test`, and `apps/mobile/integration_test`:** `flutter` is not installed in `PATH`, and `integration_test/` does not exist.
- **Live Cloudflare Workers runtime (`ClassSession` DO serialization under concurrent requests, `IssueTimers` Workflow, live `ATT_2026` D1):** Tested via `wrangler deploy --dry-run` and `node:sqlite` mocks, not deployed to staging.
- **Live browser rendering (light & dark themes, camera permission denial, USB scanner wedge):** Verified via `next build` and code inspection only.

---

## 8. Phase 5 Readiness Notes (Observations Only)

- **Period-start hot spots:** Every scan currently hits `POST /sessions/:id/scans`, which runs 1 `CLASS_SESSION` DO `fetch` + multiple sequential `coreDb` queries (`id_cards`, `students`, `settings`, `timetable_slots`) + `ATT_2026` `INSERT`. Under 6,000 students / ~100 simultaneous classes at 9:00 AM, batching the `coreDb` lookup or caching the section roster in `ClassSession` DO on `/init` will significantly reduce D1 read contention during `k6` load testing.
- **`ATT_2026` single-writer serialization:** D1 executes writes sequentially per database; batching scans (10–30 per request) and avoiding per-scan `settings`/`timetable_slots` queries will keep p95 under the 500 ms target.
- **`ATT_2027` rollover:** Centralizing `ATT_<year>` binding selection (**H-5**) and adding `academicYear` filtering to `GET /reports/attendance` (**H-2**) are prerequisites for the yearly rollover runbook.

---

## 9. Recommended Fix Order

1. **C-1** — Back `OfflineScanQueue` with `drift` SQLite, wire `workmanager`, and connect `ScannerScreen`.
2. **C-2** — Use server time (`Date.now()`) for `present`/`late` classification on online scans.
3. **C-3** — Block self-approval in `PATCH /attendance/corrections/:id` (`corr.requestedBy === actor.id`).
4. **H-1** — Add staff/section overlap conflict check in `POST /timetable`.
5. **H-2 & H-3** — Add `academicYear` filter + `audit_log` + row limit to `GET /reports/attendance`, and `audit_log` to `POST /attendance/corrections`.
6. **H-4 & H-5** — Add `apps/mobile/integration_test/offline_sync_test.dart` and centralize `getAttendanceD1(env, academicYear)`.
7. **Medium & Low (`M-1`..`M-5`, `L-1`..`L-3`)** — Rate-limit `/scans`, group discipline reports by ISO week, add DO alarm cleanup, filter `students.status = 'active'` on scan, and align Phase 3–4 web layouts with mockups.
