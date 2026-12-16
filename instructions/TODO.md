# TODO — Campus Attendance and Discipline System

Status as of 16 December 2026: **architecture v1.0 written (14 December 2026). No code exists yet.** Nothing below is done until it has been built and verified.

Phases, estimates and "done when" criteria come from `docs/architecture.md` section 17 (2 to 3 developers; a solo developer should expect about twice as long).

## Completed ✅
- Architecture document v1.0 (`docs/architecture.md`)

## Build Plan

### Phase 0 — Setup (week 1)
- [ ] Monorepo (`apps/web`, `apps/api`, `apps/jobs`, `apps/mobile`, `packages/db`, `packages/shared`), pnpm workspace
- [ ] Cloudflare accounts, Workers Paid plan, `local` / `staging` / `production` environments (own D1, R2, queues, secrets each)
- [ ] CI: lint, type check, unit and API tests, Flutter analyze and test
- [ ] `npx vinext check` against the planned Next.js features; decide vinext vs OpenNext and record an ADR
- [ ] Barcode test with real cards (`@zxing/browser`, `mobile_scanner`, USB scanner)
- [ ] Create `PROGRESS.md`, `docs/adr/`, `docs/runbooks/`, `.env.example`, `.dev.vars.example`
- **Done when:** staging deploys and a real card scans

### Phase 1 — Foundation (weeks 2–4)
- [ ] Auth: login, scrypt hashing, opaque sessions, TOTP, Turnstile, rate limits, revocation
- [ ] Roles, scope checks, permission matrix in `packages/shared`
- [ ] Org (campuses, departments), users, students, cards, CSV import
- [ ] Audit log with append-only triggers and nightly export to locked R2 bucket
- [ ] Fix API response envelope and pagination format (ADR)
- **Done when:** permission tests pass (every role against every endpoint)

### Phase 2 — Issues (weeks 5–7)
- [ ] Raise issue (scan or search, photo, category, note), evidence upload with SHA-256
- [ ] HOD flow, state machine, `version` conflict handling, Workflows timers and escalation flags
- [ ] Card hold and release (`card_custody`), temporary pass, gate screen
- [ ] Notifications (queue, FCM, email adapter, in-app)
- [ ] Student reply and appeal; appeal decided by someone other than the actor
- **Done when:** raise to close works on web and mobile

### Phase 3 — Attendance (weeks 8–10)
- [ ] Timetable, class sessions, per-year attendance database
- [ ] Scanning with duplicate control (Durable Object), manual marking with reason, submit
- [ ] Offline queue with `client_scan_id`, sync, clock-skew flag
- [ ] Corrections, `attendance_summary` recalculation job and nightly repair
- **Done when:** a real class is recorded offline and synced

### Phase 4 — Insight (weeks 11–12)
- [ ] Dashboards and reports reading summary tables
- [ ] Parent alerts (SMS gateway, DLT registration), AI note drafts (Workers AI) — both can wait
- **Done when:** reports match raw data

### Phase 5 — Hardening (weeks 13–14)
- [ ] k6 load test (all classes scanning at the start of a period), OWASP ASVS pass
- [ ] Restore drill from D1 Time Travel and R2 export
- [ ] Store submission, minimum-app-version check
- **Done when:** no open high-severity defects

### Phase 6 — Pilot (weeks 15–18)
- [ ] One department, then one campus, then both
- **Done when:** staff use it daily without paper

## Decisions to Confirm (architecture.md section 18)
- [ ] Does the barcode hold the register number or another card code?
- [ ] Real number of students, staff and periods? (sizing default: 6,000 students, 7 periods, 200 days, about 8.4 million rows a year)
- [ ] Is the 3-working-day card hold limit acceptable, and does college policy allow holding cards?
- [ ] Who decides appeals: campus admin or a committee?
- [ ] Required attendance percentage, and is it per subject or overall?
- [ ] Are students allowed to use phones on campus? (the temporary pass depends on it)
- [ ] iOS in the first release, or Android only?
- [ ] Retention periods approved by management
- [ ] Legal adviser confirms DPDP Act duties, including the educational-institution exemption for children's data

## Gaps Found in architecture.md (raise with the user before building the affected part)
- [ ] **Which statuses count as "attended"** in `attendance_summary.attended`? Not defined. Proposed default: `present`, `late` and `on_duty` count; confirm.
- [ ] **No timetable overrides.** Substitution, cancelled periods and extra classes have no table, yet `class_sessions.slot_id` is required. Decide whether v1 needs them.
- [ ] **No working-day calendar.** Timers and the 3-day hold limit use "working hours/days"; add holidays and working hours to `settings` or a new table.
- [ ] **Student replies and appeals have no table.** Proposed: store as `issue_actions` rows; define the allowed `action` values in `packages/shared`.
- [ ] **Temporary passes have no table.** Proposed: stateless signed token that rotates every 60 seconds; confirm.
- [ ] `audit_log` has no before/after columns; decide whether `reason` plus entity is enough.

## Optional Future Enhancements (architecture.md "Can wait")
- [ ] AI note drafts, positive points, risk prediction
- [ ] SMS to parents
- [ ] Release signing and store listings

## Known Limitations (from architecture.md)
- vinext reimplements the Next.js API on Vite and still has compatibility gaps; OpenNext is the fallback.
- Cloudflare Email Service sending is in beta; keep it behind an adapter and also use in-app and push.
- D1 holds at most 10 GB and runs one query at a time; hence one attendance database per academic year, no cross-database joins, and a new binding and deployment each year.
- Background sync on mobile is not guaranteed, especially on iOS.
- Ragging and harassment cases must also follow the college's statutory committee process; this system does not replace it.
- If the system is down, staff keep a paper register and enter it later as `manual`.

## Verification Snapshot
Nothing has been run yet. Fill this in only from real command output.

| Check | Result |
| --- | --- |
| Lint / type check | not run |
| API tests (Workers pool) | not run |
| Web unit and Playwright | not run |
| Flutter analyze / test | not run |
| k6 load test | not run |
| Restore drill | not run |
