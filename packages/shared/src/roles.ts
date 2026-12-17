import { z } from "zod";

export const ROLES = [
  "super_admin",
  "management",
  "campus_admin",
  "hod",
  "staff",
  "security",
  "student",
] as const;

export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super admin",
  management: "Management",
  campus_admin: "Campus admin",
  hod: "HOD",
  staff: "Staff",
  security: "Security",
  student: "Student",
};

export const ROLE_HOME_ROUTE: Record<Role, string> = {
  super_admin: "/master",
  management: "/management",
  campus_admin: "/admin",
  hod: "/hod",
  staff: "/staff",
  security: "/gate",
  student: "/student",
};

export const TOTP_REQUIRED_ROLES: ReadonlySet<Role> = new Set<Role>([
  "super_admin",
  "campus_admin",
  "hod",
]);

export const DEPARTMENTS = ["CSE", "IT", "AIDS", "ECE", "MECH", "AERO"] as const;
export const DepartmentCodeSchema = z.enum(DEPARTMENTS);
export type DepartmentCode = z.infer<typeof DepartmentCodeSchema>;
