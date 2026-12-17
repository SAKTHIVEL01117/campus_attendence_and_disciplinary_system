# Progress Tracker — Campus Attendance and Discipline System

**Source of truth:** `instructions/architecture.md` (v1.0, 14 December 2026)  
**UI specification:** `instructions/ui-design-system.md` (Academic Navy)  
**Mockups:** `public/designs/` (31 screens, light theme)  
**Last updated:** 17 December 2026  
**Overall status:** Phase 0 build finished and all checks passed (17 Dec 2026). Staging deploy and the owner's physical card scan are still pending. Phase 1 (Foundation) is next.

---

## Design Reference Rule (applies to every page task)

Every web page must be built from its mockup in `public/designs/`. Do not design a page from the description alone.

**Before building or changing any page:**
1. Open the mockup image for that page (see the Screen Map below). If you do not know the file name, run `ls public/designs/` and match by screen title or route. Keep `public/designs/README.md` up to date so the next person does not have to guess.
2. Match the mockup for layout, section order, column order, table columns, badge text and icons, button labels and placement, and density. Keep the compact spacing of the mockup; do not add extra padding or empty areas.
3. Take colours, type and spacing only from the tokens in `ui-design-system.md` Part 2. Never copy raw hex values from a mockup.
4. Use the shared components from the Phase 0 registry (`AppShell`, `Sidebar`, `Header`, `ScopeLabel`, `PageHeader`, `StatusBadge`, `CursorPagination`, `EmptyState`, `ErrorState`, `Card`, `Badge`, `Skeleton`, and so on). If a screen needs a component that does not exist, build it once in the shared registry, then add it to `ui-design-system.md` Part 8.
5. Status must always show an icon and a label, never colour alone.
6. When the page is done, compare it side by side with the mockup at 1280 px and 1440 px and fix visible differences before marking the task complete.

**What the mockups do NOT cover (use `ui-design-system.md` and `architecture.md` instead):**
- Dark theme. Use the `.dark` tokens already defined in `globals.css`.
- Loading, empty and error states. Use `Skeleton`, `EmptyState` and `ErrorState`.
- Mobile (Flutter) screens. Follow the same tokens through `app_theme.dart`.
- Real icons. The mockup sidebars have none; use `lucide-react`.
- Real data. All names, numbers and table rows in the mockups are made up, and some rows are repeated filler. Photo and evidence boxes are empty slots, and the QR is a placeholder.

**If something conflicts:** colours and spacing follow `ui-design-system.md`; behaviour, permissions and data follow `architecture.md`. The mockup decides layout only.

### Screen Map (31 mockups)

| Route | Mockup screen title | Phase |
| --- | --- | --- |
| `/login` | Login | 1 |
| `/master` | Super admin · Overview | 1 |
| `/master/organisation` | Super admin · Organisation | 1 |
| `/master/users` | Super admin · Users | 1 |
| `/master/rules` | Super admin · Rules | 1 |
| `/master/audit` | Super admin · Audit | 1 |
| `/master/settings` | Super admin · Settings | 1 |
| `/admin` | Campus admin · Dashboard | 1 |
| `/admin/students` | Campus admin · Students | 1 |
| `/admin/staff` | Campus admin · Staff | 1 |
| `/admin/cards` | Campus admin · Cards | 1 |
| `/staff/issues/new` | Staff · Raise issue | 2 |
| `/staff/issues` | Staff · My issues | 2 |
| `/hod/dashboard` | HOD · Dashboard | 2 |
| `/hod/issues/[id]` | HOD · Issue detail | 2 |
| `/hod/cards` | HOD · Held cards | 2 |
| `/admin/issues` | Campus admin · Issue desk | 2 |
| `/student/issues` | Student · Issues | 2 |
| `/student/card` | Student · ID card | 2 |
| `/student/profile` | Student · Profile | 2 |
| `/gate` | Gate | 2 |
| `/staff/today` | Staff · Today | 3 |
| `/staff/sessions/[id]` | Staff · Scan attendance | 3 |
| `/staff/attendance` | Staff · History | 3 |
| `/hod/attendance` | HOD · Attendance | 3 |
| `/student/dashboard` | Student · Dashboard | 3 |
| `/student/attendance` | Student · Attendance | 3 |
| `/admin/timetable` | Campus admin · Timetable | 3 |
| `/hod/reports` | HOD · Reports | 4 |
| `/admin/reports` | Campus admin · Reports | 4 |
| `/management` | Management · Dashboard | 4 |

---

## Phase Overview & Dependency Flow

```text
Phase 0: Setup (Week 1)  — build done, staging deploy + card scan pending
   │  Monorepo, vinext check (ADR-001), UI tokens/shell, Cloudflare envs, CI, barcode harness
   ▼
Phase 1: Foundation (Weeks 2–4)
   │  Response envelope (ADR-002), D1 schemas/triggers, Auth/TOTP/Turnstile, RBAC/Scope, Org/Students/Cards/Audit
   ▼
Phase 2: Issues, Holds & Passes (Weeks 5–7)
   │  Issue state machine + Workflows timers, R2 evidence, Card custody + 60s passes + /gate, Notifications, Mobile core
   ▼
Phase 3: Attendance & Offline Sync (Weeks 8–10)
   │  Timetable, ATT_<year> DB, ClassSession DO, Offline Drift/Workmanager sync, Summary queue + repair, Corrections
   ▼
Phase 4: Insight & Reports (Weeks 11–12)
   │  Summary-backed dashboards/reports (HOD, Admin, Management, Student), CSV export; optional SMS/AI deferred
   ▼
Phase 5: Hardening (Weeks 13–14)
   │  k6 load test, OWASP ASVS security pass, D1 Time Travel + R2 restore drill, min app version, store submission
   ▼
Phase 6: Pilot (Weeks 15–18)
      One department → Campus A → Campus A + B (daily use without paper)
```

---

## Phase 0 — Setup (Week 1)

**Goal:** Establish the monorepo, verify Next.js 16 on Cloudflare Workers, configure the Academic Navy UI token system, and prepare staging/CI/barcode testing.  
**Done when:** Staging deploys and a real ID card scans.

- [x] **Monorepo restructure (`pnpm-workspace.yaml`)**
  - Move root Next.js 16 app into `apps/web/`.
  - Scaffold `apps/api/` (Hono Worker), `apps/jobs/` (Queue + Cron Worker), `apps/mobile/` (Flutter), `packages/db/` (Drizzle + migrations), `packages/shared/` (Zod, roles, permissions, enums).
  - Create `docs/adr/`, `docs/runbooks/`, `.github/workflows/`, `.env.example`, `.dev.vars.example`.
  - Copy `instructions/architecture.md` to `docs/architecture.md` without altering v1.0 content; create `CLAUDE.md` and `PROGRESS.md`.
- [x] **`vinext` compatibility spike & ADR-001**
  - Run `npx vinext check` in `apps/web` covering App Router, Server Components, cookies, middleware, and `next/font/google` (Inter).
  - If any required feature fails, configure OpenNext adapter as fallback and document in `docs/adr/001-web-worker-adapter.md`.
- [x] **UI Design System foundation (`apps/web`)**
  - Install `shadcn/ui`, `lucide-react`, `@tanstack/react-query`, `@tanstack/react-table`, `react-hook-form`, `@hookform/resolvers`, `recharts`, `@zxing/browser`.
  - Configure `apps/web/app/globals.css` with `ui-design-system.md` Part 2 tokens (light + `.dark`), `@theme inline`, and shadcn aliases.
  - Configure `apps/web/app/layout.tsx` with Inter font and no-flash theme script.
  - Build core shell & shared UI primitives (`AppShell`, `Sidebar`, `Header`, `ScopeLabel`, `ThemeToggle`, `PageHeader`, `StatusBadge`, `CursorPagination`, `EmptyState`, `ErrorState`, `Button`, `Card`, `Input`, `Badge`, `Skeleton`, `Sonner`) and update `ui-design-system.md` Part 8 Registry.
- [x] **Cloudflare environments & bindings (`wrangler.jsonc`)**
  - Configure `local`, `staging`, `production` environments with `nodejs_compat` and bindings: `DB`, `ATT_2026`, `FILES`, `EVENTS`, `CLASS_SESSION`, `ISSUE_TIMERS`.
- [x] **CI & barcode test harness**
  - GitHub Actions PR workflow: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `flutter analyze`, `flutter test`.
  - Build barcode test harness (`@zxing/browser`, `mobile_scanner`, USB keyboard wedge) for physical card verification by the project owner.

**Phase 0 Quality Gate:** `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `wrangler deploy --dry-run` all passed (17 Dec 2026).
- [ ] Staging deploy.
- [ ] Physical card scan verified by the project owner.

---

## Phase 1 — Foundation (Weeks 2–4)

**Goal:** Core database, authentication, role/scope enforcement, organisation/user/student/card management, and immutable audit logging.  
**Done when:** Permission tests pass (every role against every endpoint).

- [ ] **Design index and missing shared components (do first)**
  - Run `ls public/designs/` and create `public/designs/README.md` mapping each image file to its route using the Screen Map above. Flag any missing or duplicate image.
  - The mockups use components that are not in the Phase 0 registry yet: `DataTable`, `SeverityBadge`, counter strip (stat cards), `RecentActivityCard`, `ConfirmDialog`, `ReasonDialog`. Build them once in `apps/web`, compare each with the mockups, and add them to `ui-design-system.md` Part 8.
- [ ] **ADR-002: API Response Envelope & Cursor Pagination**
  - Fix standard success JSON envelope and cursor pagination fields (`cursor`, `nextCursor`, `prevCursor`, `limit`) and document in `docs/adr/002-api-envelope-pagination.md`.
  - Set up Hono central error handler (`{ error: { code, message, requestId } }`), request ID middleware, structured logging (no PII/secrets), and OpenAPI generation from Zod (`packages/shared`) + Dart client generation.
- [ ] **Database (`packages/db`)**
  - Implement `architecture.md` §10.1 Core DB schema in Drizzle + committed SQL migrations (`campuses`, `departments`, `users`, `user_roles`, `sessions`, `devices`, `sections`, `students`, `id_cards`, `subjects`, `timetable_slots`, `issue_categories`, `issues`, `issue_evidence`, `issue_actions`, `card_custody`, `attendance_summary`, `notifications`, `settings`, `idempotency_keys`, `processed_events`, `audit_log`).
  - Include all `CHECK` constraints, partial unique indexes (`idx_one_live_card`, `idx_one_open_hold`), and `audit_log` append-only triggers (`audit_no_update`, `audit_no_delete`).
  - Create fake-data seed script (`pnpm db:seed`, refuses to run on production) and `pnpm create-super-admin` (prompts securely, enforces 2–3 super admins).
- [ ] **Authentication & Security (`apps/api`)**
  - `scrypt` (`node:crypto`, N=16384, r=8, p=5, unique salt).
  - 256-bit opaque session tokens (SHA-256 hashed in `sessions`; 8h web `HttpOnly`/`Secure`/`SameSite=Lax` cookie; 30d mobile bearer).
  - Forced first-login password change, Turnstile on web login, rate limiting & temporary lock, origin check on writes, encrypted TOTP required for `super_admin`, `campus_admin`, `hod`.
- [ ] **RBAC, Scope & Core Modules (`apps/api`)**
  - Encode `architecture.md` §4 permission matrix as data in `packages/shared`.
  - Enforce `authenticate → role → scope (inside every repo query) → validate → act → audit` across `auth`, `org`, `users`, `students` (CSV import with row-level error reporting), `cards` (link, block, reissue, lookup), and `audit` (search, export, nightly export to locked R2 bucket).
- [ ] **Web Portals (`apps/web`)** — build each page from its mockup (see Design Reference Rule)
  - `/login`: split-screen Academic Navy layout (navy product panel left, form right) + Turnstile + TOTP step. Mockup: **Login**.
  - `/master/*`: Overview, Organisation, Users, Rules, Audit, Settings. Mockups: **Super admin · Overview / Organisation / Users / Rules / Audit / Settings**.
  - `/admin/*`: Dashboard, Students, Staff, Cards. Mockups: **Campus admin · Dashboard / Students / Staff / Cards**.
  - For each page: counter strip, compact table, recent-activity card and toolbar exactly as in the mockup; add loading, empty and error states from the shared components.
- [ ] **Phase 1 Quality Gate**
  - Unit tests: `scrypt` params, TOTP, permission matrix, CSV parser.
  - API tests (Vitest Workers pool): **every role against every endpoint**, cross-campus/cross-department/cross-student 403 tests, `audit_log` UPDATE/DELETE rejection.
  - Design check: each Phase 1 page compared against its mockup (Design Reference Rule, step 6).

---

## Phase 2 — Issues, Evidence, Card Holds & Temporary Passes (Weeks 5–7)

**Goal:** Complete disciplinary issue lifecycle from raise to close, photo evidence, HOD/Admin workflows, card holds, 60s rotating temporary passes, and gate verification on web and mobile.  
**Done when:** Raise-to-close works end-to-end on web and mobile.

- [ ] **Issues & State Machine (`packages/shared` + `apps/api`)**
  - Implement §6.2 state machine (`raised`, `acknowledged`, `awaiting_response`, `under_review`, `action_taken`, `closed`, `appealed`, `dismissed`) in `packages/shared` and enforce in API.
  - Optimistic concurrency via `version` column (`db.batch()` returning `409 Conflict` when 0 rows updated).
  - Guard rules: reporter cannot close an issue alone; nobody decides an appeal on an action they took; super admin overrides require written reason.
  - Configurable `IssueTimers` Cloudflare Workflow: HOD acknowledgement (24 working h), student reply (48h), HOD action (72 working h), appeal window (7 days); missed deadlines set `escalation_level` flag and notify campus admin / management.
- [ ] **Evidence Uploads (`apps/api` + R2)**
  - JPEG/PNG only, ≤ 5 MB, magic-byte content check, random object key, SHA-256 stored at upload, private R2, streamed through API after permission check with every view logged.
- [ ] **Card Custody, Temporary Passes & Gate (`apps/api` + `apps/web`)**
  - `card_custody` hold/release (3-working-day default limit, overdue hold alerts).
  - Stateless signed temporary QR pass rotating every 60 seconds (`PASS_SIGNING_KEY`), `POST /passes` and `POST /passes/verify`.
  - `/gate` full-screen portal showing only photo, name, and validity (`Valid` / `Blocked` / `Expired`).
- [ ] **Notifications (`apps/jobs`)**
  - Queue consumer (`EVENTS`) with `processed_events` idempotency table.
  - In-app notifications, FCM/APNs push ("You have a new update" — no names/incident details), and swappable email adapter.
- [ ] **Web Screens** — build each page from its mockup (see Design Reference Rule)
  - `/staff/issues/new` (with `StatutoryNotice` on Ragging/Harassment) and `/staff/issues`. Mockups: **Staff · Raise issue**, **Staff · My issues**.
  - `/hod/dashboard`, `/hod/issues/[id]`, `/hod/cards`. Mockups: **HOD · Dashboard**, **HOD · Issue detail**, **HOD · Held cards**.
  - `/admin/issues`. Mockup: **Campus admin · Issue desk**.
  - `/student/issues`, `/student/card`, `/student/profile`. Mockups: **Student · Issues**, **Student · ID card**, **Student · Profile**.
  - `/gate`. Mockup: **Gate** (full-screen result panel; replace the placeholder QR pattern with the real signed pass).
- [ ] **Mobile Screens (`apps/mobile`)** — no mockups exist
  - `app_theme.dart` (`StatusColors` ThemeExtension), Inter bundled asset, `go_router` role guards, `dio` generated client, `flutter_secure_storage`, `mobile_scanner`, `image_picker` + `flutter_image_compress` (1600px, EXIF stripped, never saved to gallery).
  - Issue, pass and gate screens: derive from the matching web mockup and `ui-design-system.md`; confirm layout with the owner before building (see Open Decisions).
- [ ] **Phase 2 Quality Gate**
  - API tests: all legal/illegal state transitions, `409` version conflicts, guard rules, upload validation & view logging, pass rotation/expiry, queue idempotency.
  - Web E2E (Playwright): raise-to-close, appeal, card hold & temporary pass.
  - Design check: each Phase 2 page compared against its mockup.

---

## Phase 3 — Attendance, Durable Object & Offline Sync (Weeks 8–10)

**Goal:** Timetable management, per-year attendance D1 database, live session coordination via Durable Object, offline mobile scanning/sync, corrections, and summary recalculation.  
**Done when:** A real class is recorded offline and synced without duplicates.

- [ ] **Timetable & Per-Year Attendance DB (`packages/db` + `apps/api`)**
  - Implement `architecture.md` §10.2 `ATT_2026` schema (`class_sessions`, `attendance`, `attendance_corrections`).
  - `timetable` module + `/admin/timetable` weekly 7-period grid.
  - Enforce no cross-database joins (join student names in code).
- [ ] **Live Class Session (`ClassSession` Durable Object + `apps/api`)**
  - `GET /sessions/today`, `POST /sessions`, `GET /sessions/{id}/roster` (offline bundle), `POST /sessions/{id}/scans`, `POST /sessions/{id}/submit`.
  - Reject duplicate scans, blocked cards, and students from other sections; support manual marking with reason; mark unscanned students as `absent` (`system` rows) on submit; flag clock skew.
- [ ] **Offline Mobile Scanning (`apps/mobile`)**
  - `drift` local SQLite queue with unique `client_scan_id`, unsynced count badge, `OfflineBanner`, exponential retry via `workmanager` + sync on app open and before submit.
  - Never overwrite a submitted session via sync (surface conflicts); delete cached rosters/photos after sync, at logout, and after 24 hours.
- [ ] **Summaries & Corrections (`apps/jobs` + `apps/api`)**
  - Queue job recalculating `attendance_summary` from raw attendance rows (idempotent) + nightly repair cron.
  - `POST /attendance/corrections` and `PATCH /attendance/corrections/{id}` (HOD/CA/SA approval with required reason).
- [ ] **Web Screens** — build each page from its mockup (see Design Reference Rule)
  - `/staff/today`, `/staff/sessions/[id]`, `/staff/attendance`. Mockups: **Staff · Today**, **Staff · Scan attendance**, **Staff · History**.
  - `/hod/attendance`. Mockup: **HOD · Attendance**.
  - `/student/dashboard`, `/student/attendance`. Mockups: **Student · Dashboard**, **Student · Attendance**.
  - `/admin/timetable`. Mockup: **Campus admin · Timetable**.
- [ ] **Mobile Screens (`apps/mobile`)** — no mockups exist
  - Staff today, live/offline scanner, history, student attendance. Derive from the web mockups above and confirm with the owner.
- [ ] **Phase 3 Quality Gate**
  - API tests: duplicate scan, blocked card, wrong section, `client_scan_id` idempotency, submitted-session immutability, correction approval, summary recalculation.
  - Flutter `integration_test`: offline scan → reconnect → sync → duplicate sync no-op → submitted-session conflict.
  - Design check: each Phase 3 page compared against its mockup.

---

## Phase 4 — Insight & Reports (Weeks 11–12)

**Goal:** Summary-backed analytics, cross-campus management dashboards, and CSV exports.  
**Done when:** Reports match raw attendance and issue data.

- [ ] **Summary-Backed Reports & Dashboards (`apps/api` + `apps/web`)** — build each page from its mockup
  - `/hod/reports` (issues per week bar chart + text table summary, repeat cases). Mockup: **HOD · Reports**.
  - `/admin/reports` (department comparison + CSV export). Mockup: **Campus admin · Reports**.
  - `/management` (read-only Campus A vs Campus B dashboards and comparisons). Mockup: **Management · Dashboard**.
  - `/student` dashboard/attendance subject breakdown using configured thresholds (never hard-coded 75%). Mockups: **Student · Dashboard / Attendance**.
- [ ] **Optional / Deferred Items (only if approved)**
  - Parent SMS gateway (DLT registration) and Workers AI incident note drafts remain behind adapters / deferred.
- [ ] **Phase 4 Quality Gate**
  - Verify all report figures match raw `attendance` and `issues` queries across both campuses.
  - Design check: each Phase 4 page compared against its mockup.

---

## Phase 5 — Hardening (Weeks 13–14)

**Goal:** Performance, security, backup/restore verification, and mobile release readiness.  
**Done when:** Zero open high-severity defects.

- [ ] **Load & Security Testing**
  - `k6` load test on staging simulating all classes scanning at period start.
  - OWASP ASVS checklist pass (access control, uploads, sessions, CSP, origin checks).
- [ ] **Operations & Runbooks (`docs/runbooks/`)**
  - Document and execute restore drill (D1 Time Travel + nightly R2 export).
  - Complete runbooks: yearly attendance-database rollover (`ATT_2027`), breach response, paper-register fallback.
  - Configure alerts: error rate, slow API (>500ms p95), queue backlog, failed backup, D1 size >70%.
- [ ] **Mobile Release Prep**
  - Enforce minimum supported app version in API (`Settings` screen; mockup: **Super admin · Settings**).
  - Prepare Google Play internal testing (and TestFlight if iOS is confirmed for v1).
- [ ] **Design audit**
  - Walk all 31 screens against `public/designs/` once more; log any intentional differences in `public/designs/README.md`.

---

## Phase 6 — Pilot (Weeks 15–18)

**Goal:** Controlled rollout in production after manual approval.  
**Done when:** Staff use the system daily without paper registers.

- [ ] Deploy tagged release to production (backup first, migrations applied, manual approval recorded in `Deployment Status & Production URLs.md`).
- [ ] Roll out to one department → Campus A → Campus A + Campus B.
- [ ] Monitor period-start latency, offline sync reliability, and issue escalation timers.

---

## Open Decisions & Known Gaps (Confirm Before Affected Phases)

| Item | Current Proposed Default | Needed Before |
| --- | --- | --- |
| Barcode payload | Register number or separate card code? | Phase 0 (barcode test) |
| "Attended" statuses | `present`, `late`, `on_duty` count (configurable in `packages/shared`) | Phase 3 |
| Timetable overrides | Substitutions, cancelled periods, extra classes (no table in §10) | Phase 3 |
| Working-day calendar | Configurable holidays/working hours in `settings` for 24h/72h timers & 3-day hold | Phase 2 |
| Student replies & appeals | Stored as `issue_actions` rows with typed `action` enums | Phase 2 |
| Temporary passes | Stateless 60s rotating signed token (`PASS_SIGNING_KEY`), no DB table | Phase 2 |
| Attendance % threshold & iOS | Configurable in `settings`; Android-first unless iOS confirmed for v1 | Phase 2 / 4 |
| Legal / policy items | DPDP Act 2023 legal review, retention periods, phone-on-campus & card-hold policy | Phase 5 / Pilot |
| Mobile (Flutter) designs | No mockups yet; design key mobile screens before building | Phase 2 |
| Loading / empty / error visuals | Not in mockups; use `Skeleton`, `EmptyState`, `ErrorState` per `ui-design-system.md` | Phase 1 |
| Dark theme visuals | Not in mockups; use `.dark` tokens already in `globals.css` | Phase 1 |
