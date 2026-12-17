import {
  sqliteTable,
  text,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/sqlite-core";

export const classSessions = sqliteTable(
  "class_sessions",
  {
    id: text("id").primaryKey(),
    slotId: text("slot_id").notNull(),
    sectionId: text("section_id").notNull(),
    subjectId: text("subject_id").notNull(),
    staffUserId: text("staff_user_id").notNull(),
    date: text("date").notNull(),
    status: text("status").notNull(),
    submittedAt: text("submitted_at"),
  },
  (t) => [
    uniqueIndex("uq_session_slot_date").on(t.slotId, t.date),
    index("idx_sessions_staff").on(t.staffUserId, t.date),
  ]
);

export const attendance = sqliteTable(
  "attendance",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => classSessions.id),
    studentId: text("student_id").notNull(),
    status: text("status").notNull(),
    method: text("method").notNull(),
    clientScanId: text("client_scan_id").unique(),
    scannedAt: text("scanned_at"),
    deviceId: text("device_id"),
    note: text("note"),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.studentId] }),
    index("idx_attendance_student").on(t.studentId),
  ]
);

export const attendanceCorrections = sqliteTable("attendance_corrections", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => classSessions.id),
  studentId: text("student_id").notNull(),
  requestedStatus: text("requested_status").notNull(),
  reason: text("reason").notNull(),
  requestedBy: text("requested_by").notNull(),
  requestedAt: text("requested_at").notNull(),
  decision: text("decision"),
  decidedBy: text("decided_by"),
  decidedAt: text("decided_at"),
});
