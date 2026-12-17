import { Info } from "lucide-react";

export function StatutoryNotice() {
  return (
    <div
      role="note"
      className="flex items-start gap-2.5 rounded-lg bg-info-bg text-info p-3 text-sm"
    >
      <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <p>
        This case must also follow the college&apos;s statutory committee
        process.
      </p>
    </div>
  );
}
