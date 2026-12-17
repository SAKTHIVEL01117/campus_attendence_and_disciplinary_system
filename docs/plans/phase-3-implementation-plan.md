# Phase 3 Implementation Plan — Attendance, Durable Object & Offline Sync

**Reference:** `docs/architecture.md` (v1.0) §5, §6.1, §8, §9, §10.2, §11, §15  
**Design System:** `instructions/ui-design-system.md` (Part 6 Scanner screens, AttendanceBar, OfflineBanner)  
**Mockups:** `public/designs/` (`Staff · Today.png`, `Staff · Scan attendance.png`, `Staff · History.png`, `HOD · Attendance.png`, `Student · Dashboard.png`, `Student · Attendance.png`, `Admin · Timetable.png`)  
**Goal:** Timetable management, per-year `ATT_2026` D1 database, live session coordination via `ClassSession` Durable Object, offline mobile scanning/sync (`drift` + `workmanager`), corrections, and summary recalculation.  
**Done when:** A real class is recorded offline and synced without duplicates.

---

## 1. Database & Shared Contracts (`packages/db` + `packages/shared`)

1. **Per-Year Attendance DB (`packages/db`):**
   - Add `packages/db/src/schema/attendance.ts` and `packages/db/migrations/attendance/0001_initial_attendance.sql` matching `docs/architecture.md` §10.2:
     - `class_sessions` (`id`, `slot_id`, `section_id`, `subject_id`, `staff_user_id`, `date`, `status` CHECK `('open','submitted','cancelled')`, `submitted_at`, `UNIQUE(slot_id, date)`, `idx_sessions_staff`)
     - `attendance` (`session_id` FK, `student_id`, `status` CHECK `('present','late','absent','on_duty')`, `method` CHECK `('barcode','temp_pass','manual','system')`, `client_scan_id` UNIQUE, `scanned_at`, `device_id`, `note`, `PRIMARY KEY(session_id, student_id)`, `idx_attendance_student`)
     - `attendance_corrections` (`id`, `session_id` FK, `student_id`, `requested_status`, `reason`, `requested_by`, `requested_at`, `decision` CHECK `('approved','rejected')`, `decided_by`, `decided_at`)
   - Update `apps/api/wrangler.jsonc` `ATT_2026` bindings with `"migrations_dir": "../../packages/db/migrations/attendance"`.
   - Enforce **no cross-database joins**: `ATT_2026` queries only store IDs; student/subject/section names are joined in TypeScript from `DB` (`core`).

2. **Shared Schemas & Constants (`packages/shared`):**
   - Add `ATTENDED_STATUSES = ['present', 'late', 'on_duty']` constant and Zod schemas:
     - `CreateTimetableSlotSchema`, `OpenSessionSchema`, `RecordScansSchema` (batch of `{ studentId?, barcode?, passToken?, status?, method, clientScanId, scannedAt, deviceId?, note? }`), `SubmitSessionSchema` (`headcount`), `CreateCorrectionSchema`, `DecideCorrectionSchema`.
   - Update `docs/openapi.json` via `generate-openapi.ts`.

---

## 2. Backend API & Durable Object (`apps/api`)

1. **`timetable` module (`apps/api/src/modules/timetable/routes.ts`):**
   - `GET /timetable` (scoped by `campus` for CA, `dept` for HOD, `own` for staff; cursor paginated or by section/weekday).
   - `POST /timetable` & `DELETE /timetable/:id` (`requirePermission("manage_timetable")`, scoped to campus/dept, audited).

2. **`ClassSession` Durable Object (`apps/api/src/durable/ClassSession.ts`):**
   - Export `ClassSession` from `apps/api/src/index.ts` (matching `wrangler.jsonc` `new_sqlite_classes: ["ClassSession"]`).
   - Holds live session state in SQLite/DO storage: `sessionId`, `sectionId`, `status` (`open` | `submitted`), `startedAt`, `lateAfterMinutes`, and `scannedStudents` map (`studentId -> status`) + `seenClientScanIds` set.
   - Rejects:
     - Duplicate scans for the same student (`ALREADY_SCANNED` warning) or same `client_scan_id` (idempotent no-op).
     - Blocked/lost cards (`CARD_BLOCKED`).
     - Students not belonging to `sectionId` (`WRONG_SECTION`).
     - Any scan after `submitted` (`SESSION_SUBMITTED`, `409`).
   - Computes `late` vs `present` using `late_after_minutes` setting (default 10 min) and flags clock skew if `|serverTime - deviceTime| > 5 min`.

3. **`attendance` module (`apps/api/src/modules/attendance/routes.ts`):**
   - `GET /sessions/today`: Staff/HOD timetable slots for today's IST weekday + existing `class_sessions` status.
   - `POST /sessions`: Opens or returns existing `class_sessions` row for `(slotId, todayIstDate)` (`requirePermission("mark_attendance")`, owner check).
   - `GET /sessions/:id/roster`: Returns section students (`id`, `registerNo`, `name`, `photoKey`, active/held card `barcodeValue`) for offline caching (session owner only).
   - `POST /sessions/:id/scans`: Forwards batch to `CLASS_SESSION` DO + persists idempotently (`INSERT OR IGNORE` on `client_scan_id`) to `ATT_2026`. Supports `manual` marking with required `note` (reason).
   - `POST /sessions/:id/submit`: Locks DO + marks all unscanned roster students as `absent` (`method: 'system'`) in `ATT_2026` `db.batch()`, sets `status = 'submitted'`, and enqueues `{ type: 'attendance.submitted', sessionId, academicYear }` to `EVENTS`.
   - `POST /attendance/corrections`: Staff requests correction on a submitted session (`requirePermission("mark_attendance")` / own session).
   - `PATCH /attendance/corrections/:id`: HOD/CA/SA approves or rejects (`requirePermission("correct_attendance")`, scoped, required reason -> `audit_log`), updates `attendance` in `ATT_2026`, and enqueues `attendance.submitted` to recalculate `attendance_summary`.

---

## 3. Background Summary & Repair Jobs (`apps/jobs`)

1. **Idempotent Summary Recalculation (`processQueueEvent`):**
   - On `attendance.submitted`, query raw `attendance` rows for the affected `(student_id, subject_id)` pairs in `ATT_2026` and `INSERT OR REPLACE INTO attendance_summary` in `DB` (`core`), guarded by `processed_events`.
2. **Nightly Repair Cron (`scheduled`):**
   - Recompute `attendance_summary` from `ATT_2026` for the current academic year to heal any drift between `ATT_2026` and `DB`.

---

## 4. Web Portals (`apps/web`)

Build each screen side-by-side against its `public/designs/` mockup and add new shared components (`AttendanceBar`, `OfflineBanner`, `ScannerPanel`, `StudentPhotoCard`, `RosterList`) to `instructions/ui-design-system.md` Part 8:
1. `/admin/timetable` (`Admin · Timetable.png`) — 7-period weekly grid, section selector, slot creation.
2. `/staff/today` (`Staff · Today.png`) — Today's periods, Open/Continue/Submitted status badges.
3. `/staff/sessions/[id]` (`Staff · Scan attendance.png`) — `@zxing/browser` camera + USB input, `StudentPhotoCard`, `RosterList` (`Scanned X / Roster Y`), manual mark dialog, headcount submit confirmation.
4. `/staff/attendance` (`Staff · History.png`) — Past sessions list + correction request modal.
5. `/hod/attendance` (`HOD · Attendance.png`) — Department class view, shortage list (reading threshold from `settings`), pending correction approvals.
6. `/student/dashboard` & `/student/attendance` (`Student · Dashboard.png`, `Student · Attendance.png`) — Overall & subject-wise `AttendanceBar` (using `settings` threshold, never hard-coded 75%), open issues, card status.

---

## 5. Mobile App (`apps/mobile`)

1. **Offline SQLite (`drift`):**
   - Tables for `cached_rosters`, `pending_scans` (`client_scan_id` UUIDv7 PK, `session_id`, `payload_json`, `attempts`, `next_retry_at`), and `cached_photos`.
   - Purge cached rosters/photos after sync, on logout, and after 24 hours.
2. **Sync Engine (`workmanager` + foreground triggers):**
   - Exponential backoff retry via `workmanager`, plus immediate sync on app open and before `submit`.
   - Surface `SESSION_SUBMITTED` conflicts clearly without overwriting submitted sessions.
3. **Screens (`go_router` role-guarded):**
   - Staff Today, Live/Offline Scanner (`mobile_scanner` + `OfflineBanner` + unsynced count badge), Staff History, Student Dashboard & Attendance.

---

## 6. Phase 3 Quality Gate

- **API tests (`apps/api`):** Duplicate scan, blocked card, wrong section, `client_scan_id` idempotency, submitted-session immutability (`409`), correction approval + audit log, summary recalculation + nightly repair, cross-section/campus/dept 403s.
- **Flutter `integration_test`:** Offline scan → reconnect → sync → duplicate sync no-op → submitted-session conflict.
- **Design check:** Side-by-side comparison of all 7 Phase 3 web pages against `public/designs/`.
