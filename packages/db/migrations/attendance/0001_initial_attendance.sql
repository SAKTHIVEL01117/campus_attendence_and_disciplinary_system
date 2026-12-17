-- Attendance database migration (docs/architecture.md section 10.2)

CREATE TABLE IF NOT EXISTS class_sessions (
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
CREATE INDEX IF NOT EXISTS idx_sessions_staff ON class_sessions(staff_user_id, date);

CREATE TABLE IF NOT EXISTS attendance (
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
CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance(student_id);

CREATE TABLE IF NOT EXISTS attendance_corrections (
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
