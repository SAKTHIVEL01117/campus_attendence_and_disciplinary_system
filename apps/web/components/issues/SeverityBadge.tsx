import { StatusBadge } from "@/components/ui/StatusBadge";

export function SeverityBadge({ severity }: { severity: string }) {
  return <StatusBadge domain="severity" value={severity} />;
}
