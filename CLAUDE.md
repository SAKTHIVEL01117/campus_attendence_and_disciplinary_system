# CLAUDE.md - Campus Attendance and Discipline System

## Project Overview

One platform for two sister colleges (Campus A and Campus B) that:

- records period-wise attendance by scanning the barcode on student ID cards;
- lets staff and admins report a disciplinary incident with photo evidence;
- routes each incident to the student's HOD, who acts and reports back;
- tracks card holds, temporary passes, student replies and appeals;
- gives each role its own portal on web and mobile.

Departments: CSE, IT, AIDS, ECE, MECH, AERO, on both campuses.

**Out of scope for version 1:** automatic face recognition, fees, exams, marks, hostel, transport. Do not build them.

**`docs/architecture.md` (v1.0, 14 December 2026) is the source of truth.** This file only summarises conventions. If the two disagree, architecture.md wins; if architecture.md looks wrong, stop, write an ADR under `docs/adr/`, and ask. Items marked **(default)** in architecture.md are not yet confirmed by the college (section 18 there); do not treat them as final.

### Architecture

- **Web**: Next.js 16 (App Router) + TypeScript + Tailwind + shadcn/ui, running as a Worker on Cloudflare via **vinext** (OpenNext adapter is the fallback). No React Router.
- **Mobile**: one Flutter app for all roles (Android first; iOS is an open decision).
- **API**: Hono + TypeScript on Cloudflare Workers (`apps/api`), modular monolith.
- **Background**: one `jobs` Worker (queue consumers, cron) plus Cloudflare Workflows for issue timers.
- **Database**: Cloudflare D1 with Drizzle ORM. One core database plus **one attendance database per academic year**.
- **Files**: R2, private, no public URLs.
- **Live class session**: one Durable Object per session (duplicate-scan control, live list).
- **Outside Cloudflare**: FCM/APNs (push), an Indian SMS gateway (phase 3, DLT registration), Google Play / App Store. Email uses Cloudflare Email Service (beta) behind a swappable adapter.
- **Monorepo**: pnpm workspaces.

### Roles

`super_admin`, `management`, `campus_admin`, `hod`, `staff`, `security`, `student`.

Every request is checked for **role**, then **scope** (campus, department, own records). Students DO have login accounts (login ID is the register number). Management is read-only. Security sees card and pass status only. Keep two to three super admins.

## Repository Structure

```
campus-system/
├── apps/
│   ├── web/        # Next.js portals (student, staff, hod, admin, master, management, gate)
│   ├── api/        # Hono API Worker (+ durable/, workflows/)
│   ├── jobs/       # Queue consumers and cron
│   └── mobile/     # Flutter app
├── packages/
│   ├── db/         # Drizzle schema + migrations (core and attendance)
│   └── shared/     # Zod schemas, roles, permissions, enums, status rules
├── docs/           # architecture.md, adr/, runbooks/
├── .github/workflows/
└── pnpm-workspace.yaml
```

Module layout inside `apps/api/src/modules/<name>/`: `routes.ts`, `service.ts`, `repo.ts`, `schema.ts`. Modules: auth, org, users, students, cards, timetable, attendance, issues, evidence, reports, notifications.

## Development Conventions

### TypeScript
- Strict mode everywhere. Zod for all runtime validation; Zod schemas live in `packages/shared` and generate the OpenAPI file, which generates the Dart client.
- No `any` without a comment explaining why.
- Roles, permissions, status enums and the issue state machine live in `packages/shared` only. Never duplicate them in web or mobile code.

### API
- Base path `/api/v1`, JSON over HTTPS.
- Errors: `{ "error": { "code", "message", "requestId" } }`. Status codes: 401 not signed in, 403 no permission, 409 conflict, 422 invalid input, 429 too many requests.
- Lists use cursor pagination. Every list is paginated and every filter column is indexed.
- Writes from mobile carry an `Idempotency-Key` (stored in `idempotency_keys`).
- Order of checks: authenticate, role, scope, validate, act, audit.
- Success response envelope and pagination field names are not fixed by architecture.md. Fix them once in Phase 1 (ADR) and use them everywhere.

### Database (D1)
- IDs are UUIDv7 text. Times are UTC ISO 8601 text. Class dates are local calendar dates as text. Display in `Asia/Kolkata`.
- Schema, indexes, partial unique indexes and audit triggers are defined in architecture.md section 10. Implement them as written; do not redesign.
- Always bind parameters. Never build SQL by string concatenation.
- **No joins across databases.** Attendance rows hold IDs only; join student names in code.
- Use `db.batch()` for atomic changes. Issue updates use the `version` column; zero rows changed means return `409 Conflict`.
- The two databases cannot share a transaction. Summaries are recalculated by a queue job from raw attendance (safe to retry); a nightly job repairs mismatches.
- Queue consumers may receive an event twice; record processed IDs in `processed_events`.
- Migrations must work with both the old and the new code so rollback is safe.
- Each academic year needs a new attendance D1 binding and a deployment.
- `audit_log` is append-only (triggers). Export it nightly to a locked R2 bucket.
- Never keep permissions, sessions or card status in KV (eventually consistent). KV is for cached, non-critical settings only.

### Authentication and Security
- Opaque 256-bit session tokens; only the SHA-256 hash is stored in `sessions`. Revocation is immediate.
- Web: `HttpOnly`, `Secure`, `SameSite=Lax` cookies, origin check on every write, Turnstile on login. Session expires after 8 hours.
- Mobile: bearer token in `flutter_secure_storage`, expires after 30 days of inactivity.
- Passwords: `scrypt` from `node:crypto` (`nodejs_compat`), N=16384, r=8, p=5, unique salt. Needs Workers Paid. Do not use WebCrypto PBKDF2 (capped at 100,000 iterations).
- First login forces a password change. No public sign-up; admins create accounts.
- TOTP is required for super admin, campus admin and HOD.
- Rate limits and temporary lock on repeated failures.
- A super admin override needs a written reason and goes to the audit log. Nobody decides an appeal on an action they took. A person who raised an issue cannot close it alone.
- Uploads: JPEG or PNG, max 5 MB, content check, random object name, SHA-256 stored at upload. Files are streamed through the API after a permission check, and every view is logged.
- Never log names, photos or passwords. Logs carry request ID and user ID.

### Attendance
- Statuses: `present`, `late`, `absent`, `on_duty`. Methods: `barcode`, `temp_pass`, `manual`, `system`.
- Late after 10 minutes **(default)**.
- Staff scan cards; the server rejects duplicates, blocked cards and students from other sections. A student without a card is marked manually with a reason.
- On submit, unscanned students become `absent` (written as `system` rows).
- Offline: scans are saved on the phone with a unique `client_scan_id` and synced; resending has no effect. The server flags scans whose device time differs widely from server time.
- Only staff devices record attendance (barcodes can be copied from a photo).
- Corrections after submit need a request approved by the HOD (or CA / SA).

### Issues, Holds and Passes
- Issue states: `raised, acknowledged, awaiting_response, under_review, action_taken, closed, appealed, dismissed` (see the diagram in architecture.md 6.2). Transitions are enforced in `packages/shared` and in the API.
- Timers (defaults): HOD acknowledgement 24 working hours, student reply 48 hours, HOD action 72 working hours, appeal window 7 days. Escalation is a flag (`escalation_level`), not a status.
- Severity (low, medium, high, critical) only suggests an action; the HOD decides. Ragging and harassment must also follow the college's statutory committee process; this system does not replace it.
- Card hold: max 3 working days **(default)**, status `held`, temporary QR pass that rotates every 60 seconds, release recorded, overdue holds alert the campus admin.

### Privacy
- India's DPDP Act 2023 applies. Show a clear notice, collect only what a screen needs, let students see their records and ask for corrections, keep a breach response plan.
- Retention defaults: attendance course + 3 years, issues course + 1 year, evidence 180 days after closure, audit log 5 years.
- Push messages contain no names or incident details, only "You have a new update".
- Evidence photos on mobile: compressed to about 1600 px, location data stripped, never saved to the gallery. Cached rosters and photos are deleted after sync, at logout and after 24 hours.
- **Never copy real student data to local or staging.** Seed data is fake. Never commit real photos, rosters or ID card images.

### Web (Next.js)
- Portals under `app/(portal)/{student,staff,hod,admin,master,management,gate}`; each layout redirects users without the role (usability only; the API enforces access).
- The web Worker calls the API Worker through a service binding; the browser talks to one origin and `/api/*` is forwarded.
- Server Components for data; TanStack Query for live screens; React Hook Form + Zod; TanStack Table; Recharts; `@zxing/browser` for camera scanning (USB scanners type into a focused input).
- Never cache personal pages at the edge.
- Every screen has loading, empty and error states. Confirmation dialogs for destructive actions.

### Mobile (Flutter)
- `flutter_riverpod`, `go_router` (role guards, deep links), `dio` + generated API client, `mobile_scanner`, `drift` (offline), `flutter_secure_storage`, `image_picker` + `flutter_image_compress`, `firebase_messaging`, `workmanager`.
- Feature layout: `lib/core/` and `lib/features/<feature>/{data,domain,presentation}`.
- One app; the signed-in role decides the tabs.
- Background sync is not guaranteed (especially iOS): also sync on app open and before submit.
- The API reports a minimum supported app version; older apps must update.

### Testing
- Unit: Vitest, `flutter_test`. API: Vitest with the Workers pool, **every role against every endpoint**. Web E2E: Playwright. Mobile: `integration_test` (offline scan and sync). Load: k6 on staging. Security: OWASP ASVS checklist.
- The most important test: a user can never read data outside their scope.
- Run lint, type check and tests at the end of every phase. Never claim a test passed unless it ran and passed.

### Git Conventions
- Feature branches, descriptive commits, pull request must pass lint, type check, unit and API tests, Flutter analyze and test.
- Never commit `.env`, `.dev.vars` or secrets. Commit `.env.example` and `.dev.vars.example`.
- Merge to `main` deploys to staging; a tag deploys to production after manual approval, preceded by a backup.

## Important Files

- `docs/architecture.md` - build reference (source of truth)
- `CLAUDE.md` - this file
- `PROGRESS.md` - development progress tracker (create in Phase 0, update every phase)
- `TODO.md` - remaining work and decisions to confirm
- `Deployment Status & Production URLs.md` - what is actually deployed (update only after verifying)
- `docs/adr/` - architecture decision records (vinext vs OpenNext, response envelope, any deviation)
- `docs/runbooks/` - restore drill, yearly attendance-database rollover, breach response, paper-register fallback
- `docs/permissions.md`, `docs/testing.md`, `docs/deployment.md` - create as the matching phases land

## Environments, Bindings and Secrets

Three environments: `local` (fake data), `staging` (fake data), `production` (real data). Each has its own D1 databases, R2 buckets, queues and secrets.

Bindings (API Worker, from architecture.md section 9): `DB` (core D1), `ATT_<year>` (attendance D1, one per academic year, e.g. `ATT_2026`), `FILES` (R2), `EVENTS` (queue producer), `CLASS_SESSION` (Durable Object), `ISSUE_TIMERS` (Workflow).

Secrets (set with `wrangler secret put`; **proposed list, finalise in Phase 0 and keep `.dev.vars.example` in sync**): `TURNSTILE_SECRET`, `TOTP_ENCRYPTION_KEY`, `PASS_SIGNING_KEY`, FCM service credentials, email adapter credentials, later the SMS gateway key. Variables: `ENVIRONMENT`, `APP_ORIGIN`.

## Commands

The scripts below are the **target** set. Create them in Phase 0 and edit this list to match what actually exists.

```bash
pnpm install
pnpm dev:api            # wrangler dev, local D1/R2/queue bindings
pnpm dev:web
pnpm db:generate        # drizzle-kit generate
pnpm db:migrate:local   # apply migrations to local D1 (core + attendance)
pnpm db:seed            # FAKE data only, refuses to run against production
pnpm lint && pnpm typecheck && pnpm test
pnpm build
pnpm create-super-admin # prompts securely; refuses to run if two super admins already exist
npx vinext check        # run in week 1 to confirm Next.js feature compatibility
cd apps/mobile && flutter analyze && flutter test
```

## Resuming Work

1. Read this file.
2. Read `docs/architecture.md` (at least the sections relevant to the task).
3. Read `PROGRESS.md` for current state and `TODO.md` for next tasks.
4. Continue from the next incomplete task. Leave the repository runnable at every checkpoint.
