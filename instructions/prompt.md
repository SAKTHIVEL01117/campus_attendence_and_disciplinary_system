You are acting as a PRINCIPAL SOFTWARE ARCHITECT, SENIOR FULL-STACK
ENGINEER, FLUTTER ENGINEER, CLOUDFLARE PLATFORM ENGINEER, DATABASE
ARCHITECT, SECURITY ENGINEER, QA ENGINEER, AND DEVOPS ENGINEER.

Your task is to IMPLEMENT, TEST, DOCUMENT, AND PREPARE FOR DEPLOYMENT
the Campus Attendance and Discipline System described in
docs/architecture.md.

IMPORTANT:
Do not merely generate a plan or explain what should be built.
You must actually create the project files, implement the application,
run tests, fix errors, and continue through the build phases.

Work systematically, phase by phase.

========================================================
0. READ FIRST
========================================================

docs/architecture.md (version 1.0, 14 December 2026) is the SOURCE OF
TRUTH. Read it completely before writing any code. This prompt does
not repeat it; it tells you how to build it.

- Section numbers below ("arch §10") refer to that file.
- The database schema (arch §10), the API list (arch §11), the permission
  matrix (arch §4), the issue state machine (arch §6.2) and the build plan
  (arch §17) are implemented AS WRITTEN. Do not redesign them.
- Items marked (default) are not confirmed by the college (arch §18).
  Implement them as configurable settings, not hard-coded constants.
- If you find a conflict, a gap, or something that cannot work on the
  current Cloudflare platform, STOP that part, write a short ADR in
  docs/adr/, tell me, and continue with unrelated work. Do not silently
  change the architecture.
- docs/architecture.md must be kept current. Changes to it require my
  approval and a version bump.

Then read CLAUDE.md, PROGRESS.md and TODO.md if they exist.

========================================================
1. PROJECT OVERVIEW
========================================================

Project name: Campus Attendance and Discipline System

Scope: TWO sister colleges (two campuses, same structure), departments
CSE, IT, AIDS, ECE, MECH, AERO.

The system:
- records period-wise attendance by scanning barcodes on student ID cards;
- lets staff and admins report a disciplinary incident with photo evidence;
- routes each incident to the student's HOD, who acts and reports back;
- tracks card holds, temporary passes, student replies and appeals;
- gives every role its own portal on web and mobile.

Applications and platform:
1. WEB: Next.js 16 App Router, TypeScript, Tailwind, shadcn/ui, running
   on Cloudflare Workers (vinext, OpenNext as fallback).
2. MOBILE: ONE Flutter app for all roles (Android first; iOS pending
   decision).
3. API: Hono + TypeScript on Cloudflare Workers, one modular Worker.
4. BACKGROUND: one jobs Worker (queues, cron) + Cloudflare Workflows.
5. DATA: D1 (Drizzle ORM), R2, Durable Objects, Queues, KV (non-critical
   only), Turnstile, Workers AI (phase 4, optional).
6. MONOREPO: pnpm workspaces, GitHub.

Roles (login roles): super_admin, management (read only), campus_admin,
hod, staff, security, student.

Students DO have login accounts (login ID = register number).
Every request is checked for ROLE, then SCOPE.

OUT OF SCOPE for version 1: face recognition, fees, exams, marks,
hostel, transport. Do not build them, and do not add "placeholder"
screens for them.

========================================================
2. NON-NEGOTIABLE DEVELOPMENT RULES
========================================================

PROCESS
1. Inspect the repository before modifying anything.
2. If it is empty, initialise the monorepo (arch §14).
3. Do not overwrite existing user files without permission.
4. Maintain CLAUDE.md (conventions), PROGRESS.md (what is done and the
   exact next steps) and TODO.md (remaining work) throughout.
5. Create docs/adr/ for decisions and docs/runbooks/ for operations
   (restore drill, yearly attendance-database rollover, breach response,
   paper-register fallback).
6. Never claim a test passed, a build succeeded, or something was
   deployed unless you actually ran it and saw it succeed.
7. Fix lint, type errors and failing tests before completing a phase.
   Do not skip tests to save time.
8. Do not ask me to write code that you can write yourself.
9. If an external account, key, domain or approval is needed, write the
   integration code behind an adapter and document exactly what is
   missing.

CODE QUALITY
10. TypeScript strict mode. Zod for all runtime validation. No `any`
    without a comment.
11. Roles, permissions, enums and the issue state machine live in
    packages/shared only; web, API and mobile (via generated client) use
    them. Never duplicate them.
12. Modular monolith: one API Worker (modules with routes.ts, service.ts,
    repo.ts, schema.ts) and one jobs Worker. No microservices.
13. Do not put large features in one giant file.
14. No fake implementations. Every button, form and route must work and
    be backed by real data.
15. Avoid unnecessary dependencies.
16. No paid services beyond the Cloudflare Workers Paid plan (which the
    architecture requires) without my explicit approval.

SECURITY AND PRIVACY
17. Every endpoint has authentication, role check, SCOPE check, Zod
    validation, error handling, and an audit entry where arch §4/§12
    require it.
18. The scope check lives inside every repository query, not only in
    middleware. A user must never be able to read data outside their
    scope; test this exhaustively.
19. Always bind query parameters. No string-built SQL.
20. Never hard-code secrets. Use Wrangler secrets; commit only
    .dev.vars.example / .env.example. Never commit .dev.vars or .env.
21. NEVER copy real student data to local or staging. Seed data is
    fake. Never commit real photos, rosters, or ID card images.
22. Never keep permissions, sessions or card status in KV (eventually
    consistent).
23. Logs: structured, request ID + user ID, NO names, photos, passwords
    or tokens.
24. Push messages contain no names or incident details, only
    "You have a new update".
25. Evidence photos: JPEG/PNG only, 5 MB max, content check, random
    object name, SHA-256 stored at upload, private R2, streamed through
    the API after a permission check, every view logged, no public URLs.
26. Super admin overrides require a written reason (audit log). Super
    admins cannot edit or delete audit entries through the application.
27. Ragging and harassment cases must also follow the college's
    statutory committee process. Show this in the UI where those
    categories are used. The system does not replace that process.
28. Do not use incident data for any purpose other than the discipline
    workflow.

PLATFORM
29. Read the CURRENT official Cloudflare documentation for D1, Durable
    Objects, Workflows, Queues, R2, Turnstile, Cron Triggers, Email
    Service and vinext before using each. Do not invent configuration
    properties. Use supported syntax only.
30. D1 holds at most 10 GB and runs one query at a time: use one
    attendance database per academic year, never join across databases,
    and keep IDs in attendance rows.
31. Use db.batch() for atomic changes. Issue updates check the `version`
    column; zero rows changed returns 409 Conflict.
32. Queue consumers may get an event twice: record processed event IDs.
33. Migrations must work with both the old and new code, so a rollback
    is safe.
34. Email goes through an adapter (Cloudflare Email Service sending is
    in beta). Also deliver in-app and by push.

========================================================
3. REPOSITORY STRUCTURE
========================================================

Create exactly this monorepo (arch §14):

campus-system/
├── apps/
│   ├── web/        # Next.js: app/(auth)/login, app/(portal)/{student,
│   │               # staff,hod,admin,master,management,gate}, components/,
│   │               # features/{attendance,issues,cards,students,reports}/,
│   │               # lib/{api client, auth, permissions}
│   ├── api/        # src/index.ts, middleware/ (auth, permissions,
│   │               # validation, rate limit, audit), modules/{auth,org,
│   │               # users,students,cards,timetable,attendance,issues,
│   │               # evidence,reports,notifications}, durable/ClassSession,
│   │               # workflows/IssueTimers
│   ├── jobs/       # queue consumers and cron
│   └── mobile/     # Flutter: lib/core/{api,auth,storage,sync,theme,
│                   # router}, lib/features/{auth,attendance,issues,cards,
│                   # student,gate,notifications}/{data,domain,presentation}
├── packages/
│   ├── db/         # Drizzle schema + migrations (core and attendance)
│   └── shared/     # Zod schemas, roles, permissions, enums
├── docs/           # architecture.md, adr/, runbooks/
├── .github/workflows/
├── CLAUDE.md  PROGRESS.md  TODO.md  README.md
└── pnpm-workspace.yaml

========================================================
4. BACKEND
========================================================

Hono API Worker with: central error handler, request ID middleware,
structured logging, Zod validation, authentication, role + scope
middleware, rate limiting, origin check on writes, idempotency keys,
audit middleware, cursor pagination, OpenAPI generated from Zod (the
Dart client is generated from it), health endpoint.

Base path /api/v1. Endpoints: arch §11. Error format and status codes:
arch §11 "Response rules". The success envelope and pagination field
names are not fixed by the architecture: decide them in Phase 1, record
an ADR, and use them everywhere.

wrangler.jsonc bindings: arch §9 (DB, ATT_<year>, FILES, EVENTS,
CLASS_SESSION, ISSUE_TIMERS). Use compatibility flag nodejs_compat.
Per-environment configuration for local, staging, production.

DURABLE OBJECT (ClassSession):
- One object per live class session.
- Duplicate-scan control and the live list.
- Authoritative data stays in D1; the object is a coordinator. Handle
  restart/hibernation safely.

WORKFLOWS (IssueTimers):
- HOD acknowledgement 24 working hours, student reply 48 hours, HOD
  action 72 working hours, appeal window 7 days (all configurable).
- Missing a deadline sets an escalation flag (escalation_level), it does
  not change the main status. Escalation order: campus admin, then
  management.
- Working hours/days need a working-day calendar; see "Known gaps".

QUEUES + JOBS WORKER:
- Notifications (in-app, FCM/APNs push, email adapter), imports,
  exports, attendance summary recalculation.
- Summary recalculation reads RAW attendance and rewrites the affected
  summary rows, so a retry is safe. A nightly job repairs mismatches.
- Cron: nightly summaries, nightly D1 export and audit-log export to a
  locked R2 bucket, retention clean-up.

FILES:
- Evidence and student photos in private R2. See rule 25.

AUTH (arch §12):
- Login ID is register number or staff ID. Admin-created accounts only.
  First login forces a password change.
- scrypt from node:crypto, N=16384, r=8, p=5, unique salt. Do NOT use
  WebCrypto PBKDF2 (iteration cap too low).
- Sessions: 256-bit random token, only its SHA-256 hash stored. Web
  expires after 8 hours, mobile after 30 days of inactivity. Disabling
  a user or a lost phone revokes sessions immediately.
- TOTP required for super admin, campus admin and HOD (secret stored
  encrypted).
- Turnstile on web login, rate limits, temporary lock.
- Web cookies HttpOnly, Secure, SameSite=Lax, origin check on every
  write, content security policy.
- Keep between two and three super admins. Provide a script
  (pnpm create-super-admin) that prompts securely, hashes the password,
  has no default password, and refuses to create a fourth.

========================================================
5. DATABASE
========================================================

Implement arch §10 exactly: core database and per-year attendance
database, all tables, CHECK constraints, partial unique indexes
(idx_one_live_card, idx_one_open_hold), indexes, and the audit_log
append-only triggers.

- IDs UUIDv7 text. Times UTC ISO 8601 text. Display Asia/Kolkata.
- Drizzle schema in packages/db; SQL migrations committed.
- Scripts: create databases/bindings per environment, apply migrations
  (core + each attendance DB), fake-data seed (refuses to run against
  production), export, restore drill documentation.
- Create the next academic year's attendance database via a documented
  runbook (new D1, new binding, deploy).
- Alerts for a database above 70% of its size limit.
- Test a restore from D1 Time Travel and from the R2 export.

========================================================
6. WEB APPLICATION (arch §5, §7)
========================================================

Portals and screens exactly as listed in arch §5:
/student, /staff, /hod, /admin, /master, /management, /gate.

- Each portal layout redirects users without the role (usability only;
  the API enforces access).
- Web Worker calls the API Worker through a service binding; the
  browser talks to one origin; /api/* forwards to the API.
- Server Components for data, TanStack Query for live screens, React
  Hook Form + Zod, TanStack Table, Recharts, shadcn/ui.
- Camera scanning with @zxing/browser; USB scanners type into a focused
  input.
- Never cache personal pages at the edge.
- Every screen has loading, empty and error states; confirmation
  dialogs for destructive actions; responsive; accessible.
- Test vinext in WEEK ONE: run `npx vinext check` and a spike of the
  features you need (App Router, server components, middleware,
  cookies). If a needed feature fails, use the OpenNext adapter and
  record an ADR.

========================================================
7. MOBILE APPLICATION (arch §8)
========================================================

One Flutter app; the signed-in role decides the tabs. Screens marked M
in arch §5. Packages: flutter_riverpod, go_router, dio + generated
client, mobile_scanner, drift, flutter_secure_storage, image_picker,
flutter_image_compress, firebase_messaging, workmanager.

- Offline scanning: scans saved locally with a unique client_scan_id,
  synced with increasing retry delays, unsynced count visible. Syncing
  the same scan twice has no effect. Also sync on app open and before
  submit (background sync is not guaranteed, especially on iOS).
- Cached rosters and photos deleted after sync, at logout and after 24
  hours.
- Evidence photos: compress to about 1600 px, strip location data,
  never save to the gallery.
- Push contains no names or incident details.
- Minimum supported app version from the API; older apps must update.
- Never overwrite a submitted session through sync; show conflicts to
  the user.

========================================================
8. CORE WORKFLOWS TO IMPLEMENT EXACTLY
========================================================

8.1 ATTENDANCE (arch §6.1)
- Staff open a class session from the timetable; download roster
  (barcode, name, photo thumbnail); scan cards; the app shows the
  photo.
- Server rejects duplicates, blocked cards, students from other
  sections.
- Student without a card: manual with a reason.
- Staff compare the count with the headcount and submit. Unscanned
  students become absent.
- After submit, changes need a correction request approved by the HOD
  (or campus admin / super admin).
- Status values present, late, absent, on_duty. Late after 10 minutes
  (default, configurable).
- Only staff devices record attendance. Flag scans whose device time
  differs widely from server time.
- Reports read nightly summary tables, not millions of raw rows.

8.2 ISSUE LIFECYCLE (arch §6.2)
- States: raised, acknowledged, awaiting_response, under_review,
  action_taken, closed, appealed, dismissed. Implement the transitions
  in packages/shared and enforce them in the API.
- Guard rules: nobody decides an appeal on an action they took; a person
  who raised an issue cannot close it alone.
- When the HOD submits the action, the reporter and campus admin receive
  the report and the issue closes. Appeal window 7 days, then final.
- Severity (low, medium, high, critical) only SUGGESTS an action; the
  HOD decides. Critical goes straight to campus admin escalation.
- Optimistic concurrency with the version column (arch §9 SQL).

8.3 CARD HOLD AND TEMPORARY PASS (arch §6.4)
- HOD records a hold with reason and release date, maximum 3 working
  days (default, configurable). Card status becomes held.
- Student app shows a temporary QR pass that changes every 60 seconds;
  the gate scans the pass and attendance accepts it from a staff
  scanner. A screenshot stops working once expired.
- Release is recorded; overdue holds alert the campus admin.

8.4 PERMISSIONS (arch §4)
- Implement the matrix in packages/shared as data, and generate the API
  test matrix from it (every role against every endpoint).

========================================================
9. TESTING REQUIREMENTS
========================================================

Do not consider a phase complete without tests (arch §15).

UNIT (Vitest, flutter_test): status rules, deadline and working-hours
maths, issue state machine, attendance maths, scrypt parameters, pass
rotation.

API (Vitest with the Workers pool): EVERY role against EVERY endpoint,
including:
- A user can never read data outside their scope (campus, department,
  own records). Student cannot read another student. HOD cannot read
  another department. Campus admin cannot read the other campus.
  Security sees only name, photo, validity.
- Auth: login, wrong password, disabled user, session revoked, TOTP
  required roles, rate limit/lock, first-login password change.
- Attendance: duplicate scan, blocked card, wrong section, manual with
  reason, submit makes unscanned absent, duplicate client_scan_id is a
  no-op, submitted session cannot be modified, correction approval.
- Issues: every legal and illegal transition, version conflict returns
  409, guard rules, timers and escalation flag, appeal decided by
  someone other than the actor.
- Cards: one live card per student, one open hold per card, overdue
  hold alert.
- Uploads: wrong type, over 5 MB, tampered hash, no public URL, view
  logged.
- Audit: UPDATE and DELETE on audit_log are rejected.
- Queues: duplicate delivery is harmless; summary recalculation is
  idempotent.
- CSV import: valid rows, invalid rows shown (do not silently skip),
  duplicates, retry safe.

WEB E2E (Playwright): raise to close, appeal, card hold and temporary
pass, scope redirects.

MOBILE (integration_test): offline scan then sync, duplicate sync,
conflict with submitted session.

LOAD (k6 on staging): all classes scanning at the start of a period.

SECURITY: OWASP ASVS checklist: access control, uploads, sessions.

END-TO-END ACCEPTANCE TEST:
1. Super admin logs in with TOTP, creates a campus and department, and
   creates a campus admin (only super admin manages campuses and
   departments).
2. Campus admin creates sections, subjects, a HOD and staff, imports 10
   fake students by CSV, links cards.
3. Campus admin builds a timetable slot for the staff member.
4. Staff opens the session in the Flutter app, goes offline, scans 8
   cards, reconnects, syncs, submits. The 2 unscanned become absent.
5. A student logs in and sees the correct attendance.
6. Staff raises an issue against a student with a photo.
7. A HOD from ANOTHER department cannot see it; the student's HOD can.
8. HOD acknowledges, student is notified (push has no details), student
   replies, HOD acts and holds the card.
9. Student app shows a rotating temporary pass; the gate verifies it.
10. HOD releases the card; the report reaches the reporter and campus
    admin and the issue closes.
11. Student appeals within 7 days; campus admin (not the actor) decides.
12. Audit log holds every step; an attempted UPDATE/DELETE on it fails.
13. Cross-scope attempts return 403 and are logged.

========================================================
10. IMPLEMENTATION PHASES (arch §17)
========================================================

PHASE 0 - SETUP (week 1)
- Monorepo, Cloudflare environments (local, staging, production), CI,
  vinext check, barcode test on real cards.
- CLAUDE.md, PROGRESS.md, TODO.md, ADR folder, runbooks folder.
- Done when: staging deploys and a real card scans.
  (You cannot scan a physical card yourself. Build the test harness,
  then ask me to run it. Do not mark it done on my behalf.)

PHASE 1 - FOUNDATION (weeks 2-4)
- Auth, sessions, TOTP, roles and scope, org, users, students, cards,
  CSV import, audit log with triggers and locked export.
- Done when: permission tests pass.

PHASE 2 - ISSUES (weeks 5-7)
- Raise issue, evidence, HOD flow, Workflows timers, holds, temporary
  passes, gate screen, notifications, student reply and appeal.
- Done when: raise to close works on web and mobile.

PHASE 3 - ATTENDANCE (weeks 8-10)
- Timetable, class sessions, Durable Object, scanning, offline sync,
  corrections, summaries and repair job.
- Done when: a real class is recorded offline and synced.

PHASE 4 - INSIGHT (weeks 11-12)
- Dashboards and reports (read summary tables). Parent SMS alerts and
  Workers AI note drafts are optional and can wait.
- Done when: reports match raw data.

PHASE 5 - HARDENING (weeks 13-14)
- Load and security tests, restore drill, store submission.
- Done when: no open high-severity defects.

PHASE 6 - PILOT (weeks 15-18)
- One department, then one campus, then both.
- Done when: staff use it daily without paper.

FIRST VERSION MUST HAVE: sign-in, roles, students and cards, issue flow,
attendance scanning, audit log.
CAN WAIT: AI features, positive points, risk prediction, SMS.

========================================================
11. QUALITY GATES
========================================================

At the end of every phase:
1. Run lint.
2. Run type checking.
3. Run unit tests.
4. Run API/integration tests.
5. Run builds (web build, wrangler deploy --dry-run for each Worker,
   flutter analyze, flutter test).
6. Fix failures.
7. Update PROGRESS.md and TODO.md with real results.
8. Record important decisions as ADRs.

Never move forward with a broken foundation.

Release flow (arch §14): pull request checks; merge to main deploys to
staging and runs E2E; a tag backs up, applies production migrations and
deploys ONLY after my manual approval. Do not deploy to production
without my approval.

========================================================
12. KNOWN GAPS IN THE ARCHITECTURE
========================================================

These are not answered by architecture.md. Do not decide them
silently. Ask me (or propose in an ADR) before building the affected
part:

1. Which attendance statuses count as "attended" in
   attendance_summary.attended. Proposed default: present, late and
   on_duty count. Make it one configurable function in packages/shared.
2. No timetable overrides. Substitutions, cancelled periods and extra
   classes have no table, yet class_sessions.slot_id is required.
3. No working-day calendar for "working hours/days" timers and the
   3-day hold limit.
4. No table for student replies and appeals. Proposed: issue_actions
   rows with action values defined in packages/shared.
5. No table for temporary passes. Proposed: stateless signed token that
   rotates every 60 seconds (signing key in a Wrangler secret).
6. audit_log has no before/after columns.

Also unconfirmed (arch §18): barcode content, real sizing, hold-limit
policy, appeal decision-maker, attendance percentage rule, phones on
campus, iOS in release one, retention periods, DPDP legal confirmation.

========================================================
13. HOW TO START
========================================================

STEP 1: Read docs/architecture.md fully, then CLAUDE.md, PROGRESS.md
        and TODO.md if present. Inspect the repository.
STEP 2: Create the monorepo skeleton and CLAUDE.md, PROGRESS.md,
        TODO.md (Phase 0).
STEP 3: Run `npx vinext check` and a small spike; decide vinext vs
        OpenNext; write the ADR.
STEP 4: Set up Cloudflare environments, CI and the barcode test
        harness.
STEP 5: Phase 1 foundation, with tests.
STEP 6: Continue through each phase in order.

Do not stop after creating a project structure. Do not create route
placeholders. Build real, database-backed functionality.

If you reach a context or execution limit:
- Finish the current safe checkpoint.
- Run the available tests.
- Update PROGRESS.md and TODO.md.
- Record the exact next implementation steps.
- Leave the repository in a runnable state.

When resuming, read CLAUDE.md, PROGRESS.md and TODO.md and continue
from the next incomplete task.

At the end of a project checkpoint, report: completed modules,
remaining tasks, tables, endpoints, test summary, build summary,
required secrets and environment variables, known limitations and
security considerations.

FINAL OBJECTIVE:

Deliver a tested, secure, deployable Campus Attendance and Discipline
System: a Next.js web app, a Flutter mobile app, a Hono API on
Cloudflare Workers, D1/R2/Durable Objects/Queues/Workflows, offline-safe
barcode attendance, a complete issue and card-hold workflow with
appeals, and an append-only audit trail, suitable for a pilot in one
department and then both campuses.

BEGIN IMPLEMENTATION.
