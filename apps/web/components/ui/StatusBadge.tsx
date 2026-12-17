import {
  AlertTriangle,
  Check,
  Clock,
  Circle,
  Minus,
  ShieldAlert,
  X,
} from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";

export type StatusDomain = "attendance" | "severity" | "card" | "issue" | "flag";

interface StatusConfig {
  variant: NonNullable<BadgeProps["variant"]>;
  label: string;
  icon: "check" | "clock" | "x" | "circle" | "minus" | "triangle" | "shield";
}

const STATUS_MAP: Record<StatusDomain, Record<string, StatusConfig>> = {
  attendance: {
    present: { variant: "success", label: "Present", icon: "check" },
    late: { variant: "warning", label: "Late", icon: "clock" },
    absent: { variant: "danger", label: "Absent", icon: "x" },
    on_duty: { variant: "info", label: "On duty", icon: "circle" },
    not_marked: { variant: "neutral", label: "Not marked", icon: "minus" },
  },
  severity: {
    low: { variant: "neutral", label: "Low", icon: "circle" },
    medium: { variant: "warning", label: "Medium", icon: "circle" },
    high: { variant: "severe", label: "High", icon: "triangle" },
    critical: { variant: "danger-solid", label: "Critical", icon: "shield" },
  },
  card: {
    active: { variant: "success", label: "Active", icon: "check" },
    held: { variant: "hold", label: "Held", icon: "circle" },
    lost: { variant: "severe", label: "Lost", icon: "triangle" },
    blocked: { variant: "danger", label: "Blocked", icon: "x" },
  },
  issue: {
    raised: { variant: "info", label: "Raised", icon: "circle" },
    acknowledged: { variant: "info", label: "Acknowledged", icon: "circle" },
    awaiting_response: { variant: "warning", label: "Awaiting reply", icon: "clock" },
    under_review: { variant: "warning", label: "Under review", icon: "clock" },
    action_taken: { variant: "success", label: "Action taken", icon: "check" },
    appealed: { variant: "hold", label: "Appealed", icon: "circle" },
    closed: { variant: "neutral", label: "Closed", icon: "minus" },
    dismissed: { variant: "neutral", label: "Dismissed", icon: "minus" },
  },
  flag: {
    escalated: { variant: "danger", label: "Escalated", icon: "triangle" },
    overdue: { variant: "danger", label: "Overdue", icon: "triangle" },
  },
};

function renderIcon(icon: StatusConfig["icon"]) {
  const cls = "h-3 w-3 shrink-0";
  switch (icon) {
    case "check":
      return <Check className={cls} aria-hidden="true" />;
    case "clock":
      return <Clock className={cls} aria-hidden="true" />;
    case "x":
      return <X className={cls} aria-hidden="true" />;
    case "triangle":
      return <AlertTriangle className={cls} aria-hidden="true" />;
    case "shield":
      return <ShieldAlert className={cls} aria-hidden="true" />;
    case "minus":
      return <Minus className={cls} aria-hidden="true" />;
    default:
      return <Circle className={cls} aria-hidden="true" />;
  }
}

export function StatusBadge({
  domain,
  value,
  className,
}: {
  domain: StatusDomain;
  value: string;
  className?: string;
}) {
  const config = STATUS_MAP[domain][value] ?? {
    variant: "neutral" as const,
    label: value,
    icon: "circle" as const,
  };

  return (
    <Badge variant={config.variant} className={className}>
      {renderIcon(config.icon)}
      <span>{config.label}</span>
    </Badge>
  );
}
