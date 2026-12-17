import type { IssueStatus, Severity } from "./statuses";

/**
 * Legal issue status transitions from docs/architecture.md section 6.2.
 */
export const ISSUE_TRANSITIONS: Record<IssueStatus, readonly IssueStatus[]> = {
  raised: ["acknowledged", "dismissed"],
  acknowledged: ["awaiting_response"],
  awaiting_response: ["under_review"],
  under_review: ["action_taken", "dismissed"],
  action_taken: ["closed"],
  closed: ["appealed"],
  appealed: ["closed"],
  dismissed: [],
};

export function canTransitionIssue(
  from: IssueStatus,
  to: IssueStatus
): boolean {
  return ISSUE_TRANSITIONS[from].includes(to);
}

export const ISSUE_ACTION_TYPES = [
  "raised",
  "acknowledge",
  "notify_student",
  "student_reply",
  "action_taken",
  "close",
  "dismiss",
  "appeal",
  "appeal_decision",
  "escalate",
  "reassign",
] as const;

export type IssueActionType = (typeof ISSUE_ACTION_TYPES)[number];

export const SEVERITY_SUGGESTIONS: Record<Severity, string> = {
  low: "Verbal warning",
  medium: "Written warning, card hold",
  high: "Parent meeting",
  critical: "Immediate escalation to campus admin",
};
