"use client";

import * as React from "react";
import { formatKolkataDateTime } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/StatusBadge";

export function DeadlineChip({
  dueAt,
  escalationLevel = 0,
}: {
  dueAt: string | null;
  escalationLevel?: number;
}) {
  const [nowMs] = React.useState(() => Date.now());
  const isOverdue = dueAt ? new Date(dueAt).getTime() < nowMs : false;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {isOverdue ? <StatusBadge domain="flag" value="overdue" /> : null}
      {escalationLevel > 0 ? (
        <StatusBadge domain="flag" value="escalated" />
      ) : null}
      {dueAt ? (
        <span
          className={
            isOverdue
              ? "text-xs font-medium text-danger tabular-nums"
              : "text-xs text-text-muted tabular-nums"
          }
        >
          Due {formatKolkataDateTime(dueAt)}
        </span>
      ) : null}
    </div>
  );
}
