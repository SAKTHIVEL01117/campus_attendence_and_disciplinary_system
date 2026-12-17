-- Core database migration (docs/architecture.md section 10.1)

CREATE TABLE IF NOT EXISTS campuses (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  campus_id TEXT NOT NULL REFERENCES campuses(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE (campus_id, code)
);

CREATE TABLE IF NOT EXISTS users (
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

CREATE TABLE IF NOT EXISTS user_roles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN
    ('super_admin','management','campus_admin','hod','staff','security','student')),
  campus_id TEXT REFERENCES campuses(id),
  department_id TEXT REFERENCES departments(id)
);
CREATE INDEX IF NOT EXISTS idx_roles_user ON user_roles(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  device_id TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  platform TEXT NOT NULL CHECK (platform IN ('android','ios','web')),
  push_token TEXT,
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS sections (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES departments(id),
  batch_year INTEGER NOT NULL,
  name TEXT NOT NULL,
  UNIQUE (department_id, batch_year, name)
);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES users(id),
  register_no TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  section_id TEXT NOT NULL REFERENCES sections(id),
  photo_key TEXT,
  parent_phone TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','left','graduated'))
);
CREATE INDEX IF NOT EXISTS idx_students_section ON students(section_id);

CREATE TABLE IF NOT EXISTS id_cards (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id),
  barcode_value TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('active','held','lost','blocked')),
  issued_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_live_card ON id_cards(student_id)
  WHERE status IN ('active','held');

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES departments(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE (department_id, code)
);

CREATE TABLE IF NOT EXISTS timetable_slots (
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
CREATE INDEX IF NOT EXISTS idx_slots_staff ON timetable_slots(staff_user_id, weekday);

CREATE TABLE IF NOT EXISTS issue_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  severity TEXT NOT NULL CHECK (severity IN ('low','medium','high','critical'))
);

CREATE TABLE IF NOT EXISTS issues (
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
CREATE INDEX IF NOT EXISTS idx_issues_dept ON issues(department_id, status, due_at);
CREATE INDEX IF NOT EXISTS idx_issues_student ON issues(student_id, created_at);
CREATE INDEX IF NOT EXISTS idx_issues_reporter ON issues(raised_by, created_at);

CREATE TABLE IF NOT EXISTS issue_evidence (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id),
  object_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL,
  purged_at TEXT
);

CREATE TABLE IF NOT EXISTS issue_actions (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_actions_issue ON issue_actions(issue_id, created_at);

CREATE TABLE IF NOT EXISTS card_custody (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES id_cards(id),
  issue_id TEXT NOT NULL REFERENCES issues(id),
  held_by TEXT NOT NULL REFERENCES users(id),
  held_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  released_by TEXT REFERENCES users(id),
  released_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_open_hold ON card_custody(card_id)
  WHERE released_at IS NULL;

CREATE TABLE IF NOT EXISTS attendance_summary (
  student_id TEXT NOT NULL REFERENCES students(id),
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  academic_year TEXT NOT NULL,
  held INTEGER NOT NULL DEFAULT 0,
  attended INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (student_id, subject_id, academic_year)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  ref_id TEXT,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  response TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS processed_events (
  event_id TEXT PRIMARY KEY,
  processed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  reason TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id, created_at);

CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit log is append only'); END;

CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit log is append only'); END;
