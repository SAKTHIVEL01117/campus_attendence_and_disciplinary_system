import * as React from "react";
import { Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}: {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center text-text-muted">
      <div className="mb-3 text-text-muted">
        {icon ?? <Inbox className="h-8 w-8" aria-hidden="true" />}
      </div>
      <p className="text-sm font-medium text-text-secondary">{title}</p>
      {description ? (
        <p className="mt-1 text-xs text-text-muted max-w-sm">{description}</p>
      ) : null}
      {actionLabel && onAction ? (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
