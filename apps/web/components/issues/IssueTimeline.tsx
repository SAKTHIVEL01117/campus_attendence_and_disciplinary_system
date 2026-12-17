import { formatKolkataDateTime } from "@/lib/utils";

export interface TimelineAction {
  id: string;
  action: string;
  note: string | null;
  createdAt: string;
}

function getDotClasses(action: string): { ring: string; dot: string } {
  if (action === "action_taken" || action === "close") {
    return { ring: "bg-success-bg", dot: "bg-success" };
  }
  if (action === "student_reply" || action === "notify_student") {
    return { ring: "bg-warning-bg", dot: "bg-warning" };
  }
  if (action === "appeal" || action === "appeal_decision") {
    return { ring: "bg-hold-bg", dot: "bg-hold" };
  }
  if (action === "escalate" || action === "dismiss") {
    return { ring: "bg-danger-bg", dot: "bg-danger" };
  }
  return { ring: "bg-info-bg", dot: "bg-info" };
}

export function IssueTimeline({ actions }: { actions: TimelineAction[] }) {
  return (
    <ol className="space-y-4">
      {actions.map((item) => {
        const colors = getDotClasses(item.action);
        return (
          <li key={item.id} className="flex items-start gap-3">
            <span
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${colors.ring}`}
              aria-hidden="true"
            >
              <span className={`h-2 w-2 rounded-full ${colors.dot}`} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-text-primary capitalize">
                {item.action.replace(/_/g, " ")}
              </p>
              {item.note ? (
                <p className="text-xs text-text-secondary mt-0.5">{item.note}</p>
              ) : null}
              <p className="text-xs text-text-muted tabular-nums mt-0.5">
                {formatKolkataDateTime(item.createdAt)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
