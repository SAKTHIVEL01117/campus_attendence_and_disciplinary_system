import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/sqlite-core";

export const campuses = sqliteTable("campuses", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
});

export const departments = sqliteTable(
  "departments",
  {
    id: text("id").primaryKey(),
    campusId: text("campus_id")
      .notNull()
      .references(() => campuses.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("uq_dept_campus_code").on(t.campusId, t.code)]
);

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  loginId: text("login_id").notNull().unique(),
  email: text("email"),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  totpSecretEnc: text("totp_secret_enc"),
  mustChangePassword: integer("must_change_password").notNull().default(1),
  status: text("status").notNull().default("active"),
  createdAt: text("created_at").notNull(),
});

export const userRoles = sqliteTable(
  "user_roles",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    role: text("role").notNull(),
    campusId: text("campus_id").references(() => campuses.id),
    departmentId: text("department_id").references(() => departments.id),
  },
  (t) => [index("idx_roles_user").on(t.userId)]
);

export const sessions = sqliteTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    deviceId: text("device_id"),
    createdAt: text("created_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    revokedAt: text("revoked_at"),
  },
  (t) => [index("idx_sessions_user").on(t.userId)]
);

export const devices = sqliteTable("devices", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  platform: text("platform").notNull(),
  pushToken: text("push_token"),
  lastSeenAt: text("last_seen_at"),
});

export const sections = sqliteTable(
  "sections",
  {
    id: text("id").primaryKey(),
    departmentId: text("department_id")
      .notNull()
      .references(() => departments.id),
    batchYear: integer("batch_year").notNull(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("uq_section_dept_year_name").on(t.departmentId, t.batchYear, t.name)]
);

export const students = sqliteTable(
  "students",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .unique()
      .references(() => users.id),
    registerNo: text("register_no").notNull().unique(),
    name: text("name").notNull(),
    sectionId: text("section_id")
      .notNull()
      .references(() => sections.id),
    photoKey: text("photo_key"),
    parentPhone: text("parent_phone"),
    status: text("status").notNull().default("active"),
  },
  (t) => [index("idx_students_section").on(t.sectionId)]
);

export const idCards = sqliteTable(
  "id_cards",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .notNull()
      .references(() => students.id),
    barcodeValue: text("barcode_value").notNull().unique(),
    status: text("status").notNull(),
    issuedAt: text("issued_at").notNull(),
  },
  (t) => [
    uniqueIndex("idx_one_live_card")
      .on(t.studentId)
      .where(sql`status IN ('active','held')`),
  ]
);

export const subjects = sqliteTable(
  "subjects",
  {
    id: text("id").primaryKey(),
    departmentId: text("department_id")
      .notNull()
      .references(() => departments.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("uq_subject_dept_code").on(t.departmentId, t.code)]
);

export const timetableSlots = sqliteTable(
  "timetable_slots",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => sections.id),
    subjectId: text("subject_id")
      .notNull()
      .references(() => subjects.id),
    staffUserId: text("staff_user_id")
      .notNull()
      .references(() => users.id),
    weekday: integer("weekday").notNull(),
    startTime: text("start_time").notNull(),
    endTime: text("end_time").notNull(),
    validFrom: text("valid_from").notNull(),
    validTo: text("valid_to"),
  },
  (t) => [index("idx_slots_staff").on(t.staffUserId, t.weekday)]
);

export const issueCategories = sqliteTable("issue_categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  severity: text("severity").notNull(),
});

export const issues = sqliteTable(
  "issues",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .notNull()
      .references(() => students.id),
    departmentId: text("department_id")
      .notNull()
      .references(() => departments.id),
    categoryId: text("category_id")
      .notNull()
      .references(() => issueCategories.id),
    raisedBy: text("raised_by")
      .notNull()
      .references(() => users.id),
    description: text("description").notNull(),
    location: text("location"),
    status: text("status").notNull().default("raised"),
    escalationLevel: integer("escalation_level").notNull().default(0),
    version: integer("version").notNull().default(1),
    occurredAt: text("occurred_at").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    dueAt: text("due_at"),
  },
  (t) => [
    index("idx_issues_dept").on(t.departmentId, t.status, t.dueAt),
    index("idx_issues_student").on(t.studentId, t.createdAt),
    index("idx_issues_reporter").on(t.raisedBy, t.createdAt),
  ]
);

export const issueEvidence = sqliteTable("issue_evidence", {
  id: text("id").primaryKey(),
  issueId: text("issue_id")
    .notNull()
    .references(() => issues.id),
  objectKey: text("object_key").notNull(),
  sha256: text("sha256").notNull(),
  uploadedBy: text("uploaded_by")
    .notNull()
    .references(() => users.id),
  uploadedAt: text("uploaded_at").notNull(),
  purgedAt: text("purged_at"),
});

export const issueActions = sqliteTable(
  "issue_actions",
  {
    id: text("id").primaryKey(),
    issueId: text("issue_id")
      .notNull()
      .references(() => issues.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => users.id),
    action: text("action").notNull(),
    note: text("note"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_actions_issue").on(t.issueId, t.createdAt)]
);

export const cardCustody = sqliteTable(
  "card_custody",
  {
    id: text("id").primaryKey(),
    cardId: text("card_id")
      .notNull()
      .references(() => idCards.id),
    issueId: text("issue_id")
      .notNull()
      .references(() => issues.id),
    heldBy: text("held_by")
      .notNull()
      .references(() => users.id),
    heldAt: text("held_at").notNull(),
    dueAt: text("due_at").notNull(),
    releasedBy: text("released_by").references(() => users.id),
    releasedAt: text("released_at"),
  },
  (t) => [
    uniqueIndex("idx_one_open_hold")
      .on(t.cardId)
      .where(sql`released_at IS NULL`),
  ]
);

export const attendanceSummary = sqliteTable(
  "attendance_summary",
  {
    studentId: text("student_id")
      .notNull()
      .references(() => students.id),
    subjectId: text("subject_id")
      .notNull()
      .references(() => subjects.id),
    academicYear: text("academic_year").notNull(),
    held: integer("held").notNull().default(0),
    attended: integer("attended").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.studentId, t.subjectId, t.academicYear] })]
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    type: text("type").notNull(),
    refId: text("ref_id"),
    createdAt: text("created_at").notNull(),
    readAt: text("read_at"),
  },
  (t) => [index("idx_notifications_user").on(t.userId, t.createdAt)]
);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedBy: text("updated_by").references(() => users.id),
  updatedAt: text("updated_at").notNull(),
});

export const idempotencyKeys = sqliteTable("idempotency_keys", {
  key: text("key").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  response: text("response").notNull(),
  createdAt: text("created_at").notNull(),
});

export const processedEvents = sqliteTable("processed_events", {
  eventId: text("event_id").primaryKey(),
  processedAt: text("processed_at").notNull(),
});

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    reason: text("reason"),
    ip: text("ip"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_audit_entity").on(t.entity, t.entityId, t.createdAt)]
);

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  lockedUntil: text("locked_until"),
  updatedAt: text("updated_at").notNull(),
});
