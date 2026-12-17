# TODO — Campus Attendance and Discipline System

For the full phased checklist, see `instructions/TODO.md` and `instructions/progress-tracker.md`.

## Phase 0–2 Operational Follow-ups
- [ ] Authenticate Wrangler (`wrangler login`), create staging D1/R2/Queue resources, and deploy staging
- [ ] Run `flutter analyze && flutter test` once Flutter SDK is in `PATH` (or via GitHub Actions)
- [ ] Add Playwright E2E suite for raise-to-close, appeal, and card hold

## Next Up: Phase 3 — Attendance, Durable Object & Offline Sync
- [ ] `ATT_2026` attendance D1 schema (`class_sessions`, `attendance`, `attendance_corrections`)
- [ ] `timetable` module + `/admin/timetable`
- [ ] `ClassSession` Durable Object + `/sessions/*` endpoints
- [ ] Offline mobile `drift` queue + `workmanager` sync + `attendance_summary` recalculation
