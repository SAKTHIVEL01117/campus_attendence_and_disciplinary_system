# Campus Attendance and Discipline System: Architecture

**Version 1.0 · 14 December 2026**
Web: Next.js · Mobile: Flutter · Backend: Cloudflare

This file is the build reference for the whole system. Items marked **(default)** are chosen so work can start, and the college should confirm them (see section 18).

---

## Contents

1. Product overview
2. Key decisions
3. System architecture
4. Organisation and access hierarchy
5. Portals and screens
6. Core workflows
7. Web application (Next.js)
8. Mobile application (Flutter)
9. Backend (Cloudflare)
10. Database
11. API
12. Authentication and security
13. Privacy and retention
14. Repository and environments
15. Testing
16. Operations
17. Build plan
18. Decisions to confirm
19. Risks

---

## 1. Product overview

One platform for two sister colleges that:

- records attendance by scanning the barcode on student ID cards;
- lets staff and admins report a disciplinary incident with photo evidence;
- routes each incident to the student's HOD, who acts and reports back;
- tracks card holds, temporary passes, student replies and appeals;
- gives each role its own portal on web and mobile.

**Departments:** CSE, IT, AIDS, ECE, MECH, AERO, on two campuses.

**Out of scope for version 1:** automatic face recognition, fees, exams, marks, hostel and transport.

### Targets

| Area | Target |
| --- | --- |
| Scan to confirmation | under 1 second online |
| API response (95th percentile) | under 500 ms |
| Availability | 99.9% in college hours |
| Offline | attendance scanning works without a network |
| Recovery | restore to any minute in the last 30 days (D1 Time Travel, Workers Paid) |

### Sizing assumption

6,000 students, 7 periods a day, 200 working days, about 8.4 million attendance rows a year. **(default)** Replace with real numbers before launch.

---

## 2. Key decisions

| Topic | Decision | Reason |
| --- | --- | --- |
| Web framework | Next.js 16, App Router | Its file-based router covers all portal routing |
| React Router | Not used | It would be a second router competing with the Next.js one |
| Next.js on Cloudflare | vinext on Workers, OpenNext as fallback | Cloudflare recommends vinext for new apps |
| Mobile | One Flutter app for all roles | One codebase and one release |
| Mobile routing | `go_router` | Role-based guards and deep links |
| API | Hono on Cloudflare Workers, TypeScript | Small, fast, typed |
| Backend shape | One modular API Worker plus one background Worker | Easy to run for a small team |
| Database | Cloudflare D1 with Drizzle ORM | Managed SQLite inside Cloudflare |
| Files | R2, private | Evidence and student photos |
| Sessions | Opaque tokens, stored hashed | Access can be revoked at once |

**Test vinext in the first week.** It reimplements the Next.js API on Vite and still has compatibility gaps. Run `npx vinext check`. If a feature you need fails, use the OpenNext adapter.

### What Cloudflare does not cover

The backend runs on Cloudflare, with these outside services:

| Need | Service | Note |
| --- | --- | --- |
| Mobile push | Firebase Cloud Messaging (and APNs for iOS) | Phone push must go through Google and Apple |
| SMS to parents | An Indian SMS gateway, phase 3 | Requires DLT registration |
| App distribution | Google Play, Apple App Store | |

Email uses Cloudflare Email Service. Its sending feature is in beta and needs the Workers Paid plan, so keep it behind an adapter that can be swapped.

---

## 3. System architecture

```mermaid
flowchart TB
    subgraph Clients
        W[Next.js web portals]
        M[Flutter app]
    end
    subgraph Cloudflare
        E[DNS, TLS, WAF, rate limits]
        WEB[web Worker: Next.js]
        API[api Worker: Hono]
        DO[Durable Object: live class session]
        Q[Queues]
        JOB[jobs Worker: notify, cron]
        WF[Workflows: issue timers]
        D1[(D1: core)]
        D1A[(D1: attendance per year)]
        R2[(R2: photos, backups)]
        AI[Workers AI]
    end
    EXT[FCM, APNs, Email]

    W --> E --> WEB
    M --> E
    WEB -- service binding --> API
    E --> API
    API --> DO
    API --> D1
    API --> D1A
    API --> R2
    API --> Q
    API --> WF
    API --> AI
    Q --> JOB
    WF --> Q
    JOB --> D1
    JOB --> EXT
```

| Cloudflare product | Used for |
| --- | --- |
| Workers | Web app, API, background jobs |
| D1 | All relational data |
| R2 | Student photos, evidence, exports, backups |
| Durable Objects | One object per live class session: duplicate-scan control and live list |
| Queues | Notifications, imports, exports |
| Workflows | Issue acknowledgement and action deadlines |
| Cron Triggers | Nightly summaries, backups, retention clean-up |
| KV | Cached, non-critical settings only |
| Turnstile | Bot check on web login |
| Workers AI | Incident note drafts (phase 4) |
| Workers Logs, Analytics Engine | Monitoring |

Never keep permissions, sessions or card status in KV. KV is eventually consistent, so a blocked card could still look active.

---

## 4. Organisation and access hierarchy

```mermaid
flowchart TD
    SA[Super admin: both campuses] --> MG[Management: read only, both campuses]
    SA --> CA1[Campus admin: Campus A]
    SA --> CA2[Campus admin: Campus B]
    CA1 --> H[HOD: one department]
    H --> S[Staff]
    CA1 --> G[Security / gate]
    S -.records.-> ST[Student]
```

Campus B has the same structure as Campus A.

### Scope rules

Every request is checked for **role**, then **scope**.

| Role | Data scope |
| --- | --- |
| Super admin | Everything |
| Management | Both campuses, reports only |
| Campus admin | Own campus |
| HOD | Own department on own campus |
| Staff | Own class sessions and issues they raised |
| Security | Card and pass status only |
| Student | Own records |

### Permission matrix

SA = super admin, MG = management, CA = campus admin, ST = staff, SE = security, SU = student.

| Permission | SA | MG | CA | HOD | ST | SE | SU |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Manage campuses and departments | Yes | | | | | | |
| Create campus admins | Yes | | | | | | |
| Manage users | Yes | | Campus | | | | |
| Manage students and cards | Yes | | Campus | | | | |
| Manage timetable | Yes | | Campus | Dept | | | |
| Mark attendance | | | | Own classes | Own classes | | |
| Correct attendance after submit | Yes | | Campus | Dept | | | |
| Raise issue | Yes | | Campus | Dept | Yes | | |
| Acknowledge and act on issue | | | | Dept | | | |
| Hold or release card | Yes | | Campus | Dept | | | |
| Reassign or escalate issue | Yes | | Campus | | | | |
| Reply and appeal | | | | | | | Own |
| Decide appeal | Yes | | Campus | | | | |
| View reports | All | All | Campus | Dept | Own | | Own |
| Change rules | Yes | | | | | | |
| View audit log | Yes | | Campus | | | | |

### Guard rules

- Nobody decides an appeal on an action they took.
- A person who raised an issue cannot close it alone.
- A super admin override needs a written reason, which goes to the audit log.
- A super admin cannot edit or delete audit entries through the application.
- Keep at least two super admins, so one lost phone does not lock the system. Keep no more than three.

---

## 5. Portals and screens

Web routes are listed below. The Flutter app mirrors the screens marked **M**.

### Student `/student`

| Screen | Route | M | Content |
| --- | --- | --- | --- |
| Dashboard | `/student` | Yes | Attendance %, open issues, card status |
| Attendance | `/student/attendance` | Yes | Subject and date views |
| Issues | `/student/issues` | Yes | Evidence, reply, appeal |
| ID card | `/student/card` | Yes | Status, temporary pass |
| Profile | `/student/profile` | Yes | Details, password, notifications |

### Staff `/staff`

| Screen | Route | M | Content |
| --- | --- | --- | --- |
| Today | `/staff` | Yes | Classes and pending tasks |
| Scan attendance | `/staff/sessions/[id]` | Yes | Scanner, photo, live list, submit |
| History | `/staff/attendance` | Yes | Past sessions, correction requests |
| Raise issue | `/staff/issues/new` | Yes | Scan or search, photo, category, note |
| My issues | `/staff/issues` | Yes | Status and HOD report |

### HOD `/hod`

| Screen | Route | M | Content |
| --- | --- | --- | --- |
| Dashboard | `/hod` | Yes | New, pending, overdue |
| Issue detail | `/hod/issues/[id]` | Yes | Evidence, history, reply, actions |
| Held cards | `/hod/cards` | Yes | Holder, date, release |
| Attendance | `/hod/attendance` | Yes | Class view, shortage list |
| Reports | `/hod/reports` | | Repeat cases, trends |

### Campus admin `/admin`

| Screen | Route | M | Content |
| --- | --- | --- | --- |
| Dashboard | `/admin` | Yes | Campus summary |
| Students | `/admin/students` | | Add, CSV import, photos, deactivate |
| Staff | `/admin/staff` | | Accounts and roles |
| Cards | `/admin/cards` | Yes | Link barcode, block, reissue |
| Timetable | `/admin/timetable` | | Sections, subjects, allocation |
| Issue desk | `/admin/issues` | Yes | Reassign, escalate, appeals |
| Reports | `/admin/reports` | | Comparison and export |

### Super admin `/master`

Web only.

| Screen | Route | Content |
| --- | --- | --- |
| Overview | `/master` | Both campuses side by side |
| Organisation | `/master/org` | Campuses, departments |
| Users | `/master/users` | Admins, roles, session revoke |
| Rules | `/master/rules` | Categories, severity, deadlines, thresholds |
| Audit | `/master/audit` | Search and export |
| Settings | `/master/settings` | Notifications, retention, devices |

### Management and security

- `/management`: read-only dashboards and comparisons.
- `/gate`: scan a card or temporary pass and see only name, photo and validity. **M**

---

## 6. Core workflows

### 6.1 Attendance

1. Staff open a class session from the timetable.
2. The app downloads the roster (barcode, name, photo thumbnail).
3. Staff scan each card. The app shows the student's photo for a visual check.
4. The server rejects duplicates, blocked cards and students from other sections.
5. A student without a card is marked manually, with a reason.
6. Staff compare the count with the headcount and submit. Unscanned students become absent.
7. Later changes need a correction request approved by the HOD.

**Status values:** `present`, `late`, `absent`, `on_duty`. Late after 10 minutes. **(default)**

**Offline:** scans are saved on the phone with a unique `client_scan_id`, then synced. Sending the same scan twice has no effect. The server flags scans whose device time differs widely from server time.

**Proxy control:** only staff devices record attendance, because a barcode can be copied from a photo.

### 6.2 Issue lifecycle

```mermaid
stateDiagram-v2
    [*] --> raised
    raised --> acknowledged: HOD accepts
    raised --> dismissed: wrong student or invalid
    acknowledged --> awaiting_response: student notified
    awaiting_response --> under_review: reply or deadline passed
    under_review --> action_taken: HOD acts
    under_review --> dismissed: not proven
    action_taken --> closed: report sent
    closed --> appealed: within 7 days
    appealed --> closed: upheld or changed
    dismissed --> [*]
    closed --> [*]
```

| Timer | Default | If missed |
| --- | --- | --- |
| HOD acknowledgement | 24 working hours | Campus admin notified |
| Student reply | 48 hours | Review proceeds |
| HOD action | 72 working hours | Campus admin, then management |
| Appeal window | 7 days | Case is final |

Escalation is a flag on the issue, so it does not interrupt the main status. When the HOD submits the action, the reporter and campus admin receive the report and the issue closes.

### 6.3 Severity

| Level | Example | Suggested action |
| --- | --- | --- |
| Low | Dress code, no ID card worn | Verbal warning |
| Medium | Repeated late entry, class disruption | Written warning, card hold |
| High | Damage to property | Parent meeting |
| Critical | Violence, ragging, harassment | Immediate escalation to campus admin |

The HOD decides. The table only suggests. Ragging and harassment must also follow the college's statutory committee process, and this system does not replace it.

### 6.4 Card hold and temporary pass

1. The HOD records the hold with a reason and a release date. Maximum 3 working days. **(default)**
2. The card status becomes `held`.
3. The student app shows a temporary QR pass that changes every 60 seconds.
4. The gate scans the pass, and attendance accepts it from a staff scanner.
5. Release is recorded. Overdue holds alert the campus admin.

A screenshot of a pass stops working once it expires.

---

## 7. Web application (Next.js)

### Stack

| Need | Choice |
| --- | --- |
| Framework | Next.js 16 App Router, TypeScript |
| UI | Tailwind CSS, shadcn/ui |
| Server data | Server Components, TanStack Query for live screens |
| Forms | React Hook Form with Zod |
| Tables | TanStack Table |
| Charts | Recharts |
| Scanning | `@zxing/browser` for camera; USB scanners type into a focused input |

### Structure

```text
apps/web/
  app/
    (auth)/login/
    (portal)/
      student/  staff/  hod/  admin/  master/  management/  gate/
      layout.tsx          # session check, role menu
    forbidden.tsx
  components/             # shared UI
  features/               # attendance, issues, cards, students, reports
  lib/                    # api client, auth, permissions
```

### Rules

- The web Worker calls the API Worker through a service binding.
- The browser talks to one origin; `/api/*` is forwarded to the API.
- Each portal layout redirects users without the role. This is for usability only. The API enforces access.
- Sessions use `HttpOnly`, `Secure`, `SameSite=Lax` cookies, with an origin check on every write.
- Never cache personal pages at the edge.
- Every screen needs loading, empty and error states.

---

## 8. Mobile application (Flutter)

### Packages

| Need | Package |
| --- | --- |
| State | `flutter_riverpod` |
| Routing | `go_router` |
| HTTP | `dio` with a generated API client |
| Barcode | `mobile_scanner` |
| Offline database | `drift` |
| Secrets | `flutter_secure_storage` |
| Camera | `image_picker`, `flutter_image_compress` |
| Push | `firebase_messaging` |
| Background sync | `workmanager` |

### Structure

```text
apps/mobile/lib/
  core/        # api, auth, storage, sync, theme, router
  features/
    auth/  attendance/  issues/  cards/  student/  gate/  notifications/
      data/  domain/  presentation/
  main.dart
```

### Behaviour

- One app; the signed-in role decides the tabs.
- Offline sync queue retries with increasing delays and shows unsynced counts.
- Background sync is not guaranteed, especially on iOS, so the app also syncs when opened and before submit.
- Cached rosters and photos are deleted after sync, at logout and after 24 hours.
- Evidence photos are compressed to about 1600 px, stripped of location data and never saved to the gallery.
- Push messages contain no names or incident details, only "You have a new update".
- The API reports a minimum supported app version, and older apps must update.

---

## 9. Backend (Cloudflare)

### Structure

```text
apps/api/src/
  index.ts
  middleware/     # auth, permissions, validation, rate limit, audit
  modules/
    auth/ org/ users/ students/ cards/ timetable/
    attendance/ issues/ evidence/ reports/ notifications/
      routes.ts  service.ts  repo.ts  schema.ts
  durable/        # ClassSession
  workflows/      # IssueTimers
apps/jobs/src/    # queue consumers, cron
packages/db/      # Drizzle schema, migrations
packages/shared/  # Zod schemas, roles, permissions
```

### API Worker bindings (`wrangler.jsonc`)

```jsonc
{
  "name": "campus-api",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-01",
  "compatibility_flags": ["nodejs_compat"],
  "d1_databases": [
    { "binding": "DB", "database_name": "campus-core", "database_id": "<id>" },
    { "binding": "ATT_2026", "database_name": "campus-attendance-2026-27", "database_id": "<id>" }
  ],
  "r2_buckets": [{ "binding": "FILES", "bucket_name": "campus-files" }],
  "queues": { "producers": [{ "binding": "EVENTS", "queue": "campus-events" }] },
  "durable_objects": { "bindings": [{ "name": "CLASS_SESSION", "class_name": "ClassSession" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ClassSession"] }],
  "workflows": [{ "name": "issue-timers", "binding": "ISSUE_TIMERS", "class_name": "IssueTimers" }],
  "observability": { "enabled": true }
}
```

### Design rules

- **Attendance storage.** A D1 database holds at most 10 GB and runs one query at a time. Use one attendance database per academic year. Each new year needs a new binding and deployment.
- **No joins across databases.** Keep IDs in attendance rows and join student names in code.
- **Summaries.** The two databases cannot share a transaction. After submit, a queue job recalculates the affected summary rows from raw attendance, so a retry is safe. A nightly job repairs any mismatch.
- **Atomic changes.** Use `db.batch()`, which runs as one transaction. Issue updates check a `version` column, so two people cannot overwrite each other:

```sql
INSERT INTO issue_actions (id, issue_id, actor_id, action, note, created_at)
SELECT ?1, id, ?2, ?3, ?4, ?5 FROM issues WHERE id = ?6 AND version = ?7;

UPDATE issues SET status = ?8, version = version + 1, updated_at = ?5
WHERE id = ?6 AND version = ?7;
```

If the update changes no rows, return `409 Conflict`.

- **Queries.** Always bind parameters. Index every filter. Paginate every list.
- **Files.** The API checks permission, then streams the object from R2 and logs the view. There are no public URLs.
- **Queues** may deliver twice, so each consumer records processed event IDs.
- **Reports** read nightly summary tables, not millions of raw rows.

---

## 10. Database

Times are UTC in ISO 8601 text. IDs are UUIDv7 text. The app displays Asia/Kolkata.

### 10.1 Core database

```sql
-- core
CREATE TABLE campuses (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE departments (
  id TEXT PRIMARY KEY,
  campus_id TEXT NOT NULL REFERENCES campuses(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE (campus_id, code)
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  login_id TEXT NOT NULL UNIQUE,
  email TEXT,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  totp_secret_enc TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at TEXT NOT NULL
);

CREATE TABLE user_roles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN
    ('super_admin','management','campus_admin','hod','staff','security','student')),
  campus_id TEXT REFERENCES campuses(id),
  department_id TEXT REFERENCES departments(id)
);
CREATE INDEX idx_roles_user ON user_roles(user_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  device_id TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  platform TEXT NOT NULL CHECK (platform IN ('android','ios','web')),
  push_token TEXT,
  last_seen_at TEXT
);

CREATE TABLE sections (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES departments(id),
  batch_year INTEGER NOT NULL,
  name TEXT NOT NULL,
  UNIQUE (department_id, batch_year, name)
);

CREATE TABLE students (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES users(id),
  register_no TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  section_id TEXT NOT NULL REFERENCES sections(id),
  photo_key TEXT,
  parent_phone TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','left','graduated'))
);
CREATE INDEX idx_students_section ON students(section_id);

CREATE TABLE id_cards (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id),
  barcode_value TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('active','held','lost','blocked')),
  issued_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_one_live_card ON id_cards(student_id)
  WHERE status IN ('active','held');

CREATE TABLE subjects (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES departments(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE (department_id, code)
);

CREATE TABLE timetable_slots (
  id TEXT PRIMARY KEY,
  section_id TEXT NOT NULL REFERENCES sections(id),
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  staff_user_id TEXT NOT NULL REFERENCES users(id),
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  valid_from TEXT NOT NULL,
  valid_to TEXT
);
CREATE INDEX idx_slots_staff ON timetable_slots(staff_user_id, weekday);

CREATE TABLE issue_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  severity TEXT NOT NULL CHECK (severity IN ('low','medium','high','critical'))
);

CREATE TABLE issues (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id),
  department_id TEXT NOT NULL REFERENCES departments(id),
  category_id TEXT NOT NULL REFERENCES issue_categories(id),
  raised_by TEXT NOT NULL REFERENCES users(id),
  description TEXT NOT NULL,
  location TEXT,
  status TEXT NOT NULL DEFAULT 'raised' CHECK (status IN
    ('raised','acknowledged','awaiting_response','under_review',
     'action_taken','closed','appealed','dismissed')),
  escalation_level INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  due_at TEXT
);
CREATE INDEX idx_issues_dept ON issues(department_id, status, due_at);
CREATE INDEX idx_issues_student ON issues(student_id, created_at);
CREATE INDEX idx_issues_reporter ON issues(raised_by, created_at);

CREATE TABLE issue_evidence (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id),
  object_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL,
  purged_at TEXT
);

CREATE TABLE issue_actions (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_actions_issue ON issue_actions(issue_id, created_at);

CREATE TABLE card_custody (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES id_cards(id),
  issue_id TEXT NOT NULL REFERENCES issues(id),
  held_by TEXT NOT NULL REFERENCES users(id),
  held_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  released_by TEXT REFERENCES users(id),
  released_at TEXT
);
CREATE UNIQUE INDEX idx_one_open_hold ON card_custody(card_id)
  WHERE released_at IS NULL;

CREATE TABLE attendance_summary (
  student_id TEXT NOT NULL REFERENCES students(id),
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  academic_year TEXT NOT NULL,
  held INTEGER NOT NULL DEFAULT 0,
  attended INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (student_id, subject_id, academic_year)
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  ref_id TEXT,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL
);

CREATE TABLE idempotency_keys (
  key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  response TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE processed_events (
  event_id TEXT PRIMARY KEY,
  processed_at TEXT NOT NULL
);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  reason TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id, created_at);

CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit log is append only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit log is append only'); END;
```

### 10.2 Attendance database (one per academic year)

```sql
-- attendance
CREATE TABLE class_sessions (
  id TEXT PRIMARY KEY,
  slot_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  staff_user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','submitted','cancelled')),
  submitted_at TEXT,
  UNIQUE (slot_id, date)
);
CREATE INDEX idx_sessions_staff ON class_sessions(staff_user_id, date);

CREATE TABLE attendance (
  session_id TEXT NOT NULL REFERENCES class_sessions(id),
  student_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present','late','absent','on_duty')),
  method TEXT NOT NULL CHECK (method IN ('barcode','temp_pass','manual','system')),
  client_scan_id TEXT UNIQUE,
  scanned_at TEXT,
  device_id TEXT,
  note TEXT,
  PRIMARY KEY (session_id, student_id)
);
CREATE INDEX idx_attendance_student ON attendance(student_id);

CREATE TABLE attendance_corrections (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES class_sessions(id),
  student_id TEXT NOT NULL,
  requested_status TEXT NOT NULL CHECK (requested_status IN ('present','late','absent','on_duty')),
  reason TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  decision TEXT CHECK (decision IN ('approved','rejected')),
  decided_by TEXT,
  decided_at TEXT
);
```

---

## 11. API

Base path `/api/v1`. JSON over HTTPS. The OpenAPI file is generated from Zod schemas and produces the Dart client.

| Method and path | Purpose | Who |
| --- | --- | --- |
| `POST /auth/login` | Sign in | All |
| `POST /auth/totp` | Second factor | Admins, HOD |
| `POST /auth/logout` | End session | All |
| `GET /me` | Profile, roles, permissions | All |
| `GET /students` | Search, scoped | Staff and above |
| `GET /students/lookup?barcode=` | Find by card | Staff, HOD, CA, security |
| `POST /students/import` | CSV import | CA, SA |
| `POST /cards` , `PATCH /cards/{id}` | Link, block, reissue | CA, SA |
| `GET /sessions/today` | Staff timetable | Staff, HOD |
| `POST /sessions` | Open class session | Staff, HOD |
| `GET /sessions/{id}/roster` | Roster for offline use | Session owner |
| `POST /sessions/{id}/scans` | Record one or many scans | Session owner |
| `POST /sessions/{id}/submit` | Finalise | Session owner |
| `POST /attendance/corrections` | Request change | Staff |
| `PATCH /attendance/corrections/{id}` | Approve or reject | HOD, CA, SA |
| `POST /issues` | Raise issue | Staff and above |
| `GET /issues` , `GET /issues/{id}` | List and detail, scoped | By scope |
| `POST /issues/{id}/evidence` | Upload photo | Reporter, HOD |
| `POST /issues/{id}/actions` | Move status, add note | By role and status |
| `POST /issues/{id}/response` | Student reply | Student |
| `POST /issues/{id}/appeal` | Appeal | Student |
| `POST /cards/{id}/hold` , `/release` | Custody | HOD, CA, SA |
| `POST /passes` , `POST /passes/verify` | Temporary pass | Student, gate and staff |
| `GET /reports/attendance` , `/discipline` | Reports | By scope |
| `GET /audit` | Audit search | SA, CA |

### Response rules

```json
{ "error": { "code": "ISSUE_CONFLICT", "message": "This issue was updated. Reload it.", "requestId": "..." } }
```

- `401` not signed in, `403` no permission, `409` conflict, `422` invalid input, `429` too many requests.
- Lists use cursor pagination.
- Writes from mobile carry an `Idempotency-Key`.

---

## 12. Authentication and security

### Sign-in

- Login ID is the register number or staff ID. Admins create accounts; there is no public sign-up.
- First login forces a password change.
- Passwords use `scrypt` from `node:crypto` with N=16384, r=8, p=5 and a unique salt. Workers caps WebCrypto PBKDF2 at 100,000 iterations, which is below OWASP guidance.
- Password hashing needs more CPU than the free plan allows, so use Workers Paid.
- Sessions: 256-bit random token; only its SHA-256 hash is stored. Web expires after 8 hours, mobile after 30 days of inactivity.
- TOTP is required for super admin, campus admin and HOD.
- Disabling a user or losing a phone revokes sessions immediately.

### Controls

| Threat | Control |
| --- | --- |
| Password guessing | Turnstile, rate limits, temporary lock |
| Reading another student's data | Scope check in every repository query |
| Malicious upload | JPEG or PNG only, 5 MB limit, content check, random object name |
| Evidence tampering | SHA-256 stored at upload |
| False reports | Reporter named, student reply, HOD review, appeal |
| Cross-site attacks | Secure cookies, origin check, content security policy |
| SQL injection | Bound parameters only |
| Leaked secrets | Wrangler secrets, never in Git |
| Compromised Cloudflare account | Two-factor login, few members, scoped API tokens |

The audit triggers stop changes through normal queries. A person with database admin access could still remove them, so export the audit log nightly to an R2 bucket with a lock rule.

---

## 13. Privacy and retention

India's Digital Personal Data Protection Act 2023 applies. Its 2025 Rules phase in the main duties over 18 months from November 2025. The Rules give educational institutions a limited exemption from parental consent for children's data, for purposes such as educational monitoring and safety. Have the college's legal adviser confirm what applies.

- Show students a clear notice of what is collected and why.
- Collect only what a screen needs.
- Let students see their records and ask for corrections.
- Have a breach response plan with a named owner.
- Do not use incident data for advertising or unrelated purposes.

| Data | Keep for **(default)** |
| --- | --- |
| Attendance | Course duration plus 3 years |
| Issue records | Course duration plus 1 year |
| Evidence photos | 180 days after closure, longer if appealed or legally required |
| Audit log | 5 years |
| Application logs | Plan default, with no personal data |

---

## 14. Repository and environments

```text
campus-system/
  apps/  web/  api/  jobs/  mobile/
  packages/  db/  shared/
  docs/  architecture.md
  .github/workflows/
  pnpm-workspace.yaml
```

| Environment | Purpose | Data |
| --- | --- | --- |
| local | Development with local bindings | Fake |
| staging | Testing and demos | Fake |
| production | Live | Real |

Each environment has its own D1 databases, R2 buckets, queues and secrets. Never copy real student data to local or staging.

### Release pipeline

1. Pull request: lint, type check, unit and API tests, Flutter analyze and test.
2. Merge to `main`: apply migrations to staging, deploy, run end-to-end tests.
3. Tag release: back up, apply production migrations, deploy after manual approval.
4. Mobile: internal testing, then store release.

Migrations must work with both the old and new code, so a rollback is safe.

---

## 15. Testing

| Type | Tool | Must cover |
| --- | --- | --- |
| Unit | Vitest, `flutter_test` | Status rules, deadlines, attendance maths |
| API | Vitest with the Workers pool | Every role against every endpoint |
| Web end to end | Playwright | Raise to close, appeal, card hold |
| Mobile | `integration_test` | Offline scan and sync |
| Load | k6 on staging | All classes scanning at the start of a period |
| Security | OWASP ASVS checklist | Access control, uploads, sessions |

The most important test: a user can never read data outside their scope.

---

## 16. Operations

- **Logs:** structured, with request ID and user ID, and no names, photos or passwords.
- **Alerts:** error rate, slow API, queue backlog, failed backup, database above 70% of its size limit.
- **Backups:** D1 Time Travel, plus a nightly export to R2. Test a restore every term.
- **Yearly task:** create the new attendance database, promote sections, disable leavers.
- **Cost:** Workers Paid starts at USD 5 a month. D1, R2, Queues and AI usage above the included amounts is extra. Set a billing alert.
- **Fallback:** if the system is down, staff keep a paper register and enter it later as `manual`.

---

## 17. Build plan

Estimates assume 2 to 3 developers. A solo developer should expect about twice as long.

| Phase | Weeks | Deliverables | Done when |
| --- | --- | --- | --- |
| 0. Setup | 1 | Monorepo, Cloudflare environments, CI, vinext check, barcode test | Staging deploys and a real card scans |
| 1. Foundation | 2–4 | Auth, roles, org, students, cards, CSV import, audit | Permission tests pass |
| 2. Issues | 5–7 | Raise, evidence, HOD flow, holds, passes, notifications | Raise to close works on web and mobile |
| 3. Attendance | 8–10 | Timetable, scanning, offline sync, corrections, summaries | A real class is recorded offline and synced |
| 4. Insight | 11–12 | Dashboards, reports, parent alerts, AI note drafts | Reports match raw data |
| 5. Hardening | 13–14 | Load and security tests, restore drill, store submission | No open high-severity defects |
| 6. Pilot | 15–18 | One department, then one campus, then both | Staff use it daily without paper |

### First version must have

Sign-in, roles, students and cards, issue flow, attendance scanning, audit log.

### Can wait

AI features, positive points, risk prediction, SMS.

---

## 18. Decisions to confirm

- [ ] Does the barcode hold the register number or another card code?
- [ ] Real number of students, staff and periods?
- [ ] Is the 3-day card hold limit acceptable, and is holding cards allowed by college policy?
- [ ] Who decides appeals: campus admin or a committee?
- [ ] Attendance percentage required, and is it per subject or overall?
- [ ] Are students allowed to use phones on campus? The temporary pass depends on it.
- [ ] iOS in the first release, or Android only?
- [ ] Retention periods, approved by management.

---

## 19. Risks

| Risk | Effect | Response |
| --- | --- | --- |
| Copied barcodes | Proxy attendance | Staff-only scanning, photo check, headcount |
| Weak campus network | Lost scans | Offline queue |
| Staff find scanning slow | Low adoption | Time it in the pilot; allow mark-all then fix |
| Bad imported data | Wrong student charged | Validate imports, require photo confirmation |
| vinext compatibility gap | Build or runtime failure | Check early, OpenNext fallback |
| Email beta changes | Missed messages | Adapter, plus in-app and push |
| One developer knows everything | Stalled maintenance | Keep this file current, write runbooks |
