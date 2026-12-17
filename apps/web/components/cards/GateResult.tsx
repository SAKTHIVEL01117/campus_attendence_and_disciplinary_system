import { Check, X } from "lucide-react";
import { formatKolkataDateTime } from "@/lib/utils";

export function GateResult({
  valid,
  name,
  photoUrl,
  reason,
  validUntil,
}: {
  valid: boolean;
  name?: string;
  photoUrl?: string | null;
  reason?: string;
  validUntil?: string;
}) {
  return (
    <div
      className={
        valid
          ? "rounded-xl border border-success bg-success-bg p-8 flex flex-col md:flex-row items-center gap-8 min-h-[360px]"
          : "rounded-xl border border-danger bg-danger-bg p-8 flex flex-col md:flex-row items-center gap-8 min-h-[360px]"
      }
    >
      <div className="h-44 w-36 shrink-0 overflow-hidden rounded-xl border border-border bg-surface flex items-center justify-center text-xs text-text-muted">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt={name ?? "Student photo"}
            className="h-full w-full object-cover"
          />
        ) : (
          "Photo"
        )}
      </div>
      <div className="space-y-2 text-center md:text-left">
        <div
          className={`inline-flex items-center gap-2 text-3xl font-bold leading-10 ${
            valid ? "text-success" : "text-danger"
          }`}
        >
          {valid ? (
            <Check className="h-8 w-8" aria-hidden="true" />
          ) : (
            <X className="h-8 w-8" aria-hidden="true" />
          )}
          <span>{valid ? "Valid" : (reason ?? "Blocked")}</span>
        </div>
        {name ? (
          <p className="text-xl font-semibold text-text-primary">{name}</p>
        ) : null}
        {validUntil ? (
          <p className="text-sm text-text-secondary tabular-nums">
            Valid until {formatKolkataDateTime(validUntil)} · Temporary pass
          </p>
        ) : null}
      </div>
    </div>
  );
}
