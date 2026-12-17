import { describe, expect, it } from "vitest";
import {
  ROLES,
  PERMISSION_MATRIX,
  hasPermission,
  canTransitionIssue,
} from "./index";

describe("@campus/shared Phase 0 invariants", () => {
  it("defines all 7 roles from architecture.md section 4", () => {
    expect(ROLES).toEqual([
      "super_admin",
      "management",
      "campus_admin",
      "hod",
      "staff",
      "security",
      "student",
    ]);
  });

  it("enforces management as strictly read-only", () => {
    expect(hasPermission("management", "view_reports")).toBe(true);
    expect(hasPermission("management", "manage_users")).toBe(false);
    expect(hasPermission("management", "raise_issue")).toBe(false);
    expect(PERMISSION_MATRIX.view_reports.management).toBe("all");
  });

  it("enforces legal issue state transitions from section 6.2", () => {
    expect(canTransitionIssue("raised", "acknowledged")).toBe(true);
    expect(canTransitionIssue("raised", "closed")).toBe(false);
    expect(canTransitionIssue("closed", "appealed")).toBe(true);
    expect(canTransitionIssue("dismissed", "closed")).toBe(false);
  });
});
