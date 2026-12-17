import { z } from "zod";

export const ATTENDANCE_STATUSES = [
  "present",
  "late",
  "absent",
  "on_duty",
] as const;
export const AttendanceStatusSchema = z.enum(ATTENDANCE_STATUSES);
export type AttendanceStatus = z.infer<typeof AttendanceStatusSchema>;

export const ATTENDANCE_METHODS = [
  "barcode",
  "temp_pass",
  "manual",
  "system",
] as const;
export const AttendanceMethodSchema = z.enum(ATTENDANCE_METHODS);
export type AttendanceMethod = z.infer<typeof AttendanceMethodSchema>;

export const CARD_STATUSES = ["active", "held", "lost", "blocked"] as const;
export const CardStatusSchema = z.enum(CARD_STATUSES);
export type CardStatus = z.infer<typeof CardStatusSchema>;

export const SEVERITY_LEVELS = ["low", "medium", "high", "critical"] as const;
export const SeveritySchema = z.enum(SEVERITY_LEVELS);
export type Severity = z.infer<typeof SeveritySchema>;

export const ISSUE_STATUSES = [
  "raised",
  "acknowledged",
  "awaiting_response",
  "under_review",
  "action_taken",
  "closed",
  "appealed",
  "dismissed",
] as const;
export const IssueStatusSchema = z.enum(ISSUE_STATUSES);
export type IssueStatus = z.infer<typeof IssueStatusSchema>;

export const SESSION_STATUSES = ["open", "submitted", "cancelled"] as const;
export const SessionStatusSchema = z.enum(SESSION_STATUSES);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const ATTENDED_STATUSES: readonly AttendanceStatus[] = [
  "present",
  "late",
  "on_duty",
] as const;

export function isAttendedStatus(status: string): boolean {
  return (ATTENDED_STATUSES as readonly string[]).includes(status);
}
