import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  hintTone = "muted",
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  hintTone?: "muted" | "danger" | "success" | "warning";
  className?: string;
}) {
  const hintColor =
    hintTone === "danger"
      ? "text-danger"
      : hintTone === "success"
        ? "text-success"
        : hintTone === "warning"
          ? "text-warning"
          : "text-text-muted";

  return (
    <Card className={cn("p-5", className)}>
      <p className="text-sm text-text-secondary">{label}</p>
      <p className="mt-1 text-3xl font-semibold leading-9 text-text-primary tabular-nums">
        {value}
      </p>
      {hint ? <p className={cn("mt-1 text-xs", hintColor)}>{hint}</p> : null}
    </Card>
  );
}
