import { Badge } from "@/components/ui/badge";

export function ScopeLabel({ label }: { label: string }) {
  return <Badge variant="primary-subtle">{label}</Badge>;
}
