import { z } from "zod";
import { RoleSchema, DepartmentCodeSchema } from "./roles";
import { CardStatusSchema, SeveritySchema } from "./statuses";

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
  }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorSchema>;

export const PaginationMetaSchema = z.object({
  nextCursor: z.string().nullable(),
  prevCursor: z.string().nullable(),
  limit: z.number().int().min(1).max(100),
});
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export const CursorQuerySchema = z.object({
  cursor: z.string().optional(),
  direction: z.enum(["next", "prev"]).default("next"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function apiSuccessSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    data: dataSchema,
    requestId: z.string(),
  });
}

export function apiListSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    data: z.array(itemSchema),
    pagination: PaginationMetaSchema,
    requestId: z.string(),
  });
}

export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.string(),
  environment: z.string(),
  timestamp: z.string(),
  minAppVersion: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// --- Auth ---

export const LoginInputSchema = z.object({
  loginId: z.string().trim().min(2).max(64),
  password: z.string().min(1).max(128),
  platform: z.enum(["web", "android", "ios"]).default("web"),
  turnstileToken: z.string().optional(),
});

export const TotpVerifyInputSchema = z.object({
  challengeToken: z.string().min(16),
  code: z.string().regex(/^\d{6}$/, "Enter a 6-digit code"),
});

export const ChangePasswordInputSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(128),
});

// --- Org ---

export const CreateCampusInputSchema = z.object({
  code: z.string().trim().min(2).max(16).toUpperCase(),
  name: z.string().trim().min(2).max(100),
});

export const CreateDepartmentInputSchema = z.object({
  campusId: z.string().min(1),
  code: DepartmentCodeSchema,
  name: z.string().trim().min(2).max(100),
});

export const CreateSectionInputSchema = z.object({
  departmentId: z.string().min(1),
  batchYear: z.coerce.number().int().min(2020).max(2100),
  name: z.string().trim().min(1).max(32),
});

export const CreateSubjectInputSchema = z.object({
  departmentId: z.string().min(1),
  code: z.string().trim().min(2).max(24).toUpperCase(),
  name: z.string().trim().min(2).max(100),
});

export const UpdateRulesInputSchema = z.object({
  reason: z.string().trim().min(20, "Reason must be at least 20 characters"),
  settings: z.record(z.string(), z.string()),
});

export const CreateIssueCategoryInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  severity: SeveritySchema,
  reason: z.string().trim().min(20, "Reason must be at least 20 characters"),
});

// --- Users ---

export const CreateUserInputSchema = z.object({
  loginId: z.string().trim().min(2).max(64),
  name: z.string().trim().min(2).max(100),
  email: z.string().email().optional().or(z.literal("")),
  password: z.string().min(10).max(128),
  role: RoleSchema,
  campusId: z.string().nullable().optional(),
  departmentId: z.string().nullable().optional(),
});

export const UpdateUserStatusInputSchema = z.object({
  status: z.enum(["active", "disabled"]),
  reason: z.string().trim().min(10).max(500).optional(),
});

// --- Students & Cards ---

export const CreateStudentInputSchema = z.object({
  registerNo: z.string().trim().min(3).max(32),
  name: z.string().trim().min(2).max(100),
  sectionId: z.string().min(1),
  parentPhone: z.string().trim().max(20).optional(),
  initialPassword: z.string().min(10).max(128).optional(),
});

export const ImportStudentsInputSchema = z.object({
  csv: z.string().min(1).max(2_000_000),
});

export const LinkCardInputSchema = z.object({
  studentId: z.string().min(1),
  barcodeValue: z.string().trim().min(3).max(128),
});

export const UpdateCardInputSchema = z.object({
  status: CardStatusSchema.optional(),
  barcodeValue: z.string().trim().min(3).max(128).optional(),
  reason: z.string().trim().min(5).max(500).optional(),
});

// --- Phase 2: Issues, Evidence, Card Holds & Passes ---

export const CreateIssueInputSchema = z.object({
  studentId: z.string().min(1),
  categoryId: z.string().min(1),
  description: z.string().trim().min(5).max(2000),
  location: z.string().trim().max(200).optional(),
  occurredAt: z.string().datetime().optional(),
});

export const IssueActionInputSchema = z.object({
  action: z.enum(["acknowledge", "action_taken", "dismiss", "reassign"]),
  version: z.number().int().min(1),
  note: z.string().trim().max(2000).optional(),
  actionLabel: z.string().trim().max(120).optional(),
});

export const StudentReplyInputSchema = z.object({
  version: z.number().int().min(1),
  note: z.string().trim().min(3, "Reply cannot be empty").max(2000),
});

export const AppealInputSchema = z.object({
  version: z.number().int().min(1),
  note: z.string().trim().min(10, "Appeal reason must be at least 10 characters").max(2000),
});

export const AppealDecisionInputSchema = z.object({
  version: z.number().int().min(1),
  decision: z.enum(["upheld", "changed"]),
  note: z.string().trim().min(20, "Decision reason must be at least 20 characters").max(2000),
});

export const HoldCardInputSchema = z.object({
  issueId: z.string().min(1),
  reason: z.string().trim().min(5).max(500),
  workingDays: z.coerce.number().int().min(1).max(3).default(3),
});

export const ReleaseCardInputSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const VerifyPassInputSchema = z.object({
  token: z.string().min(10),
});

export const CreateTimetableSlotInputSchema = z.object({
  sectionId: z.string().min(1),
  subjectId: z.string().min(1),
  staffUserId: z.string().min(1),
  weekday: z.coerce.number().int().min(1).max(7),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM format"),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM format"),
  validFrom: z.string().min(10),
  validTo: z.string().min(10).nullable().optional(),
});

export const OpenSessionInputSchema = z.object({
  slotId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const ScanItemInputSchema = z.object({
  clientScanId: z.string().min(1),
  barcode: z.string().trim().min(1).optional(),
  passToken: z.string().trim().min(10).optional(),
  studentId: z.string().min(1).optional(),
  method: z.enum(["barcode", "temp_pass", "manual"]),
  status: z.enum(["present", "late", "absent", "on_duty"]).optional(),
  scannedAt: z.string().min(10).optional(),
  deviceId: z.string().max(128).optional(),
  note: z.string().trim().max(500).optional(),
});

export const RecordScansInputSchema = z.object({
  scans: z.array(ScanItemInputSchema).min(1).max(200),
});

export const SubmitSessionInputSchema = z.object({
  headcount: z.coerce.number().int().min(0).max(500),
});

export const CreateCorrectionInputSchema = z.object({
  sessionId: z.string().min(1),
  studentId: z.string().min(1),
  requestedStatus: z.enum(["present", "late", "absent", "on_duty"]),
  reason: z.string().trim().min(10, "Reason must be at least 10 characters").max(500),
});

export const DecideCorrectionInputSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().min(10, "Reason must be at least 10 characters").max(500),
});
