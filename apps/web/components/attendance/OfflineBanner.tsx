import { WifiOff } from "lucide-react";

export function OfflineBanner({ unsyncedCount }: { unsyncedCount: number }) {
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 rounded-lg bg-warning-bg text-warning px-4 py-2 text-sm font-medium"
    >
      <div className="flex items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Offline mode — scans are saved locally and will sync automatically.</span>
      </div>
      {unsyncedCount > 0 ? (
        <span className="rounded-sm bg-surface px-2 py-0.5 text-xs font-semibold text-warning tabular-nums">
          {unsyncedCount} unsynced
        </span>
      ) : null}
    </div>
  );
}
