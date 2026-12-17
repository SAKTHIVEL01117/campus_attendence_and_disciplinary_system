export function AttendanceBar({
  held,
  attended,
  thresholdPct = 75,
}: {
  held: number;
  attended: number;
  thresholdPct?: number;
}) {
  const pct = held > 0 ? Math.round((attended / held) * 100) : 100;
  const fillClass =
    pct >= thresholdPct
      ? "bg-success"
      : pct >= Math.max(0, thresholdPct - 10)
        ? "bg-warning"
        : "bg-danger";

  return (
    <div className="flex items-center gap-3">
      <div className="h-1 flex-1 rounded-full bg-border overflow-hidden">
        <div
          className={`h-full rounded-full ${fillClass}`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
      <span className="w-10 text-right text-xs font-medium text-text-primary tabular-nums">
        {pct}%
      </span>
    </div>
  );
}
