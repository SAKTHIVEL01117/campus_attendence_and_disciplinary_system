# Campus Attendance and Discipline System

One platform for two sister colleges. Staff scan the barcode on student ID cards to record attendance, staff and admins report disciplinary incidents with photo evidence, and each incident is routed to the student's HOD, who acts and reports back. Every role gets its own portal on web and mobile.

> **Status: pre-implementation.** The architecture is written ([docs/architecture.md](docs/architecture.md), v1.0, 14 December 2026); the code is not. Everything below describes the system to be built. See [TODO.md](TODO.md) for progress and [Deployment Status & Production URLs.md](<Deployment Status & Production URLs.md>) for what is actually deployed (currently nothing).

## Scope

- **Colleges:** two campuses, same structure on each.
- **Departments:** CSE, IT, AIDS, ECE, MECH, AERO.
- **Roles:** super admin, management (read only), campus admin, HOD, staff, security/gate, student.
- **Out of scope for version 1:** automatic face recognition, fees, exams, marks, hostel and transport.

### Targets

| Area | Target |
| --- | --- |
| Scan to confirmation | under 1 second online |
| API response (95th percentile) | under 500 ms |
| Availability | 99.9% in college hours |
| Offline | attendance scanning works without a network |
| Recovery | restore to any minute in the last 30 days (D1 Time Travel) |

Sizing assumption **(default)**: 6,000 students, 7 periods a day, 200 working days, about 8.4 million attendance rows a year. Replace with real numbers before launch.

## Architecture

```
 Next.js web portals            Flutter app (all roles)
        │                              │
        └──────────────┬───────────────┘
                       ▼
        Cloudflare edge: DNS, TLS, WAF, rate limits
                       │
        ┌──────────────┴──────────────┐
        ▼                             ▼
  web Worker (Next.js)  ──service──▶  api Worker (Hono)
                                       │
     ┌──────────┬──────────┬───────────┼───────────┬───────────┐
     ▼          ▼          ▼           ▼           ▼           ▼
  D1 core   D1 attendance  R2     Durable Object  Queues    Workflows
            (one per year) files  (live class)       │      (issue timers)
                                                     ▼
                                              jobs Worker ──▶ FCM / APNs / Email
```

Full diagram and Cloudflare product list: architecture.md section 3.

## Tech Stack

| Component | Technology |
| --- | --- |
| **Web** | Next.js 16 (App Router), TypeScript, Tailwind CSS, shadcn/ui, TanStack Query and Table, React Hook Form + Zod, Recharts, `@zxing/browser`; runs on Cloudflare Workers via vinext (OpenNext fallback) |
| **Mobile** | Flutter, `flutter_riverpod`, `go_router`, `dio`, `mobile_scanner`, `drift`, `flutter_secure_storage`, `firebase_messaging`, `workmanager` |
| **API** | Hono + TypeScript on Cloudflare Workers, Zod, OpenAPI generated from Zod (also generates the Dart client) |
| **Database** | Cloudflare D1 with Drizzle ORM: one core database plus one attendance database per academic year |
| **Files** | Cloudflare R2 (private; evidence, student photos, exports, backups) |
| **Realtime / async** | Durable Objects (live class session), Queues, Workflows, Cron Triggers |
| **Auth** | Opaque session tokens (SHA-256 hashed), scrypt passwords, TOTP for admins and HODs, Turnstile |
| **Outside Cloudflare** | FCM and APNs (push), an Indian SMS gateway (later), Google Play and App Store |
| **Monorepo** | pnpm workspaces |

## Features (planned for version 1)

### Attendance
- Open a class session from the timetable, download the roster for offline use, scan each ID card and see the student's photo for a visual check.
- Duplicate scans, blocked cards and students from other sections are rejected by the server. Students without a card are marked manually with a reason.
- Unscanned students become absent on submit. Later changes need a correction request approved by the HOD.
- Statuses: `present`, `late` (after 10 minutes, default), `absent`, `on_duty`.
- Works offline: scans queue on the phone with a unique `client_scan_id` and sync later without duplicates.

### Issues and discipline
- Staff and admins raise an incident by scanning or searching for the student, taking a photo, choosing a category and adding a note.
- The issue goes to the student's HOD: acknowledge, notify the student, student replies, HOD reviews and acts, the report goes to the reporter and campus admin, the issue closes. Students can appeal within 7 days.
- Deadlines (HOD acknowledgement 24 working hours, student reply 48 hours, HOD action 72 working hours) escalate to the campus admin and then management.
- Severity (low, medium, high, critical) suggests an action; the HOD decides.
- Ragging and harassment must also follow the college's statutory committee process; this system does not replace it.

### Card holds and temporary passes
- The HOD records a hold with a reason and release date (max 3 working days, default). The student app then shows a temporary QR pass that changes every 60 seconds.
- The gate scans a card or pass and sees only name, photo and validity. Overdue holds alert the campus admin.

### Portals

| Portal | Route | Who | Web | Mobile |
| --- | --- | --- | --- | --- |
| Student | `/student` | Students | ✓ | ✓ |
| Staff | `/staff` | Staff | ✓ | ✓ |
| HOD | `/hod` | HODs | ✓ | ✓ (reports are web only) |
| Campus admin | `/admin` | Campus admins | ✓ | partly |
| Super admin | `/master` | Super admins | ✓ | — |
| Management | `/management` | Management | ✓ read only | — |
| Gate | `/gate` | Security | ✓ | ✓ |

Screen-by-screen list: architecture.md section 5.

### Security and privacy
- Every request is checked for role, then scope; the scope check is inside every repository query.
- Append-only audit log (database triggers) exported nightly to a locked R2 bucket. A super admin override needs a written reason.
- Evidence photos are private, hashed at upload, streamed through the API with every view logged, and purged 180 days after closure (default).
- Push messages never contain names or incident details.
- India's DPDP Act 2023 applies; have the college's legal adviser confirm what applies.

## Planned Project Structure

```
campus-system/
├── apps/
│   ├── web/      # Next.js portals: (auth)/login, (portal)/{student,staff,hod,admin,master,management,gate}
│   ├── api/      # Hono Worker: middleware/, modules/, durable/ClassSession, workflows/IssueTimers
│   ├── jobs/     # queue consumers and cron
│   └── mobile/   # Flutter: lib/core, lib/features/{auth,attendance,issues,cards,student,gate,notifications}
├── packages/
│   ├── db/       # Drizzle schema and migrations
│   └── shared/   # Zod schemas, roles, permissions
├── docs/         # architecture.md, adr/, runbooks/
├── .github/workflows/
└── pnpm-workspace.yaml
```

## Prerequisites

- Node.js LTS (check the minimum version Next.js 16 requires) and pnpm
- Flutter SDK (stable) for the mobile app
- A Cloudflare account on the **Workers Paid** plan (scrypt hashing needs more CPU than the free plan allows; Time Travel keeps 30 days)
- Firebase project (FCM) for push; Apple developer account only if iOS ships in the first release

## Quick Start (target; available once Phase 0 is done)

```bash
git clone <repo-url>
cd campus-system
pnpm install

cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm db:migrate:local
pnpm db:seed                # fake data only
pnpm create-super-admin

pnpm dev:api                # wrangler dev
pnpm dev:web

cd apps/mobile && flutter pub get && flutter run
```

Script names are the plan; the real list lives in `CLAUDE.md` once Phase 0 creates it.

## Environments

| Environment | Purpose | Data |
| --- | --- | --- |
| local | Development with local bindings | Fake |
| staging | Testing and demos | Fake |
| production | Live | Real |

Each environment has its own D1 databases, R2 buckets, queues and secrets. Never copy real student data to local or staging. Secrets go in `wrangler secret put`, never in Git.

## API Summary (`/api/v1`)

| Method and path | Purpose | Who |
| --- | --- | --- |
| `POST /auth/login`, `/auth/totp`, `/auth/logout` | Sign in, second factor, sign out | All / admins and HODs |
| `GET /me` | Profile, roles, permissions | All |
| `GET /students`, `GET /students/lookup?barcode=` | Search, find by card | By scope |
| `POST /students/import` | CSV import | CA, SA |
| `POST /cards`, `PATCH /cards/{id}` | Link, block, reissue | CA, SA |
| `POST /cards/{id}/hold`, `/release` | Custody | HOD, CA, SA |
| `GET /sessions/today`, `POST /sessions` | Timetable, open class session | Staff, HOD |
| `GET /sessions/{id}/roster` | Roster for offline use | Session owner |
| `POST /sessions/{id}/scans`, `/submit` | Record scans, finalise | Session owner |
| `POST /attendance/corrections`, `PATCH /attendance/corrections/{id}` | Request, approve or reject | Staff / HOD, CA, SA |
| `POST /issues`, `GET /issues`, `GET /issues/{id}` | Raise, list, detail | By scope |
| `POST /issues/{id}/evidence`, `/actions`, `/response`, `/appeal` | Evidence, status moves, student reply, appeal | By role and status |
| `POST /passes`, `POST /passes/verify` | Temporary pass | Student / gate and staff |
| `GET /reports/attendance`, `/discipline` | Reports | By scope |
| `GET /audit` | Audit search | SA, CA |

Errors use `{ "error": { "code", "message", "requestId" } }` with 401, 403, 409, 422 and 429. Lists use cursor pagination. Mobile writes carry an `Idempotency-Key`. The OpenAPI file is generated from the Zod schemas.

## Testing

| Type | Tool | Must cover |
| --- | --- | --- |
| Unit | Vitest, `flutter_test` | Status rules, deadlines, attendance maths |
| API | Vitest with the Workers pool | Every role against every endpoint |
| Web end to end | Playwright | Raise to close, appeal, card hold |
| Mobile | `integration_test` | Offline scan and sync |
| Load | k6 on staging | All classes scanning at the start of a period |
| Security | OWASP ASVS checklist | Access control, uploads, sessions |

The most important test: a user can never read data outside their scope.

## Release Pipeline

1. Pull request: lint, type check, unit and API tests, Flutter analyze and test.
2. Merge to `main`: apply migrations to staging, deploy, run end-to-end tests.
3. Tag release: back up, apply production migrations, deploy after manual approval.
4. Mobile: internal testing, then store release.

Migrations must work with both the old and new code so a rollback is safe.

## Operations

- Alerts: error rate, slow API, queue backlog, failed backup, database above 70% of its size limit.
- Backups: D1 Time Travel plus a nightly export to R2. Test a restore every term.
- Yearly: create the new attendance database and binding, promote sections, disable leavers.
- Fallback: if the system is down, staff keep a paper register and enter it later as `manual`.
- Cost: Workers Paid starts at USD 5 a month; D1, R2, Queues and AI usage above included amounts is extra. Set a billing alert.

## Key Design Decisions

1. **Next.js App Router only**, no React Router (it would compete with the Next.js router).
2. **vinext on Workers**, OpenNext as the fallback; test in the first week.
3. **One Flutter app** for all roles, `go_router` guards.
4. **One modular API Worker plus one jobs Worker**, no microservices.
5. **D1 + Drizzle**, one attendance database per academic year, no cross-database joins.
6. **Opaque hashed session tokens**, so access can be revoked at once.
7. **Private R2**, no public URLs.
8. **KV only for non-critical cached settings**, never permissions, sessions or card status.
9. **Offline-first scanning** with idempotent sync.
10. **Email behind an adapter** because Cloudflare Email Service sending is in beta.

## Documentation

| Document | Description |
| --- | --- |
| [Architecture](docs/architecture.md) | Build reference: decisions, schema, API, security, build plan |
| [CLAUDE.md](CLAUDE.md) | Project conventions for Claude Code sessions |
| [TODO.md](TODO.md) | Remaining work, decisions to confirm, known gaps |
| [Deployment status](<Deployment Status & Production URLs.md>) | What is deployed and verified |

## License

Private — All rights reserved.
