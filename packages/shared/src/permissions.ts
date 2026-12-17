import type { Role } from "./roles";

export type ScopeLevel = "all" | "campus" | "dept" | "own" | "none";

export const PERMISSIONS = [
  "manage_campuses_departments",
  "create_campus_admins",
  "manage_users",
  "manage_students_cards",
  "manage_timetable",
  "mark_attendance",
  "correct_attendance",
  "raise_issue",
  "acknowledge_act_issue",
  "hold_release_card",
  "reassign_escalate_issue",
  "reply_appeal_issue",
  "decide_appeal",
  "view_reports",
  "change_rules",
  "view_audit_log",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * Permission matrix from docs/architecture.md section 4.
 * Single source of truth used by API RBAC checks, web navigation, and test matrix generation.
 */
export const PERMISSION_MATRIX: Record<Permission, Record<Role, ScopeLevel>> = {
  manage_campuses_departments: {
    super_admin: "all",
    management: "none",
    campus_admin: "none",
    hod: "none",
    staff: "none",
    security: "none",
    student: "none",
  },
  create_campus_admins: {
    super_admin: "all",
    management: "none",
    campus_admin: "none",
    hod: "none",
    staff: "none",
    security: "none",
    student: "none",
  },
  manage_users: {
    super_admin: "all",
    management: "none",
    campus_admin: "campus",
    hod: "none",
    staff: "none",
    security: "none",
    student: "none",
  },
  manage_students_cards: {
    super_admin: "all",
    management: "none",
    campus_admin: "campus",
    hod: "none",
    staff: "none",
    security: "none",
    student: "none",
  },
  manage_timetable: {
    super_admin: "all",
    management: "none",
    campus_admin: "campus",
    hod: "dept",
    staff: "none",
    security: "none",
    student: "none",
  },
  mark_attendance: {
    super_admin: "none",
    management: "none",
    campus_admin: "none",
    hod: "own",
    staff: "own",
    security: "none",
    student: "none",
  },
  correct_attendance: {
    super_admin: "all",
    management: "none",
    campus_admin: "campus",
    hod: "dept",
    staff: "none",
    security: "none",
    student: "none",
  },
  raise_issue: {
    super_admin: "all",
    management: "none",
    campus_admin: "campus",
    hod: "dept",
    staff: "all",
    security: "none",
    student: "none",
  },
  acknowledge_act_issue: {
    super_admin: "none",
    management: "none",
    campus_admin: "none",
    hod: "dept",
    staff: "none",
    security: "none",
    student: "none",
  },
  hold_release_card: {
    super_admin: "all",
    management: "none",
    campus_admin: "campus",
    hod: "dept",
    staff: "none",
    security: "none",
    student: "none",
  },
  reassign_escalate_issue: {
    super_admin: "all",
    management: "none",
    campus_admin: "campus",
    hod: "none",
    staff: "none",
    security: "none",
    student: "none",
  },
  reply_appeal_issue: {
    super_admin: "none",
    management: "none",
    campus_admin: "none",
    hod: "none",
    staff: "none",
    security: "none",
    student: "own",
  },
  decide_appeal: {
    super_admin: "all",
    management: "none",
    campus_admin: "campus",
    hod: "none",
    staff: "none",
    security: "none",
    student: "none",
  },
  view_reports: {
    super_admin: "all",
    management: "all",
    campus_admin: "campus",
    hod: "dept",
    staff: "own",
    security: "none",
    student: "own",
  },
  change_rules: {
    super_admin: "all",
    management: "none",
    campus_admin: "none",
    hod: "none",
    staff: "none",
    security: "none",
    student: "none",
  },
  view_audit_log: {
    super_admin: "all",
    management: "none",
    campus_admin: "campus",
    hod: "none",
    staff: "none",
    security: "none",
    student: "none",
  },
};

export function getPermissionScope(role: Role, permission: Permission): ScopeLevel {
  return PERMISSION_MATRIX[permission][role];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return getPermissionScope(role, permission) !== "none";
}
