import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ErrorState({
  message = "Something went wrong. Please try again.",
  requestId,
  onRetry,
}: {
  message?: string;
  requestId?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <AlertCircle className="h-8 w-8 text-danger mb-3" aria-hidden="true" />
      <p className="text-sm font-medium text-text-primary">{message}</p>
      {requestId ? (
        <p className="mt-1 text-xs text-text-muted tabular-nums">
          Request ID: {requestId}
        </p>
      ) : null}
      {onRetry ? (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
