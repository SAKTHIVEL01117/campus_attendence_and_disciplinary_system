import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge, type StatusDomain } from "@/components/ui/StatusBadge";

export interface ActivityItem {
  id: string;
  timeLabel: string;
  description: string;
  domain: StatusDomain;
  statusValue: string;
}

export function RecentActivityCard({
  title = "Recent activity",
  items,
}: {
  title?: string;
  items: ActivityItem[];
}) {
  return (
    <Card className="p-0 overflow-hidden">
      <CardHeader className="px-6 py-4 border-b border-border">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      {items.length === 0 ? (
        <p className="px-6 py-6 text-sm text-text-muted">No recent activity.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li
              key={item.id}
              className="px-6 py-3 flex items-center justify-between gap-4 text-sm"
            >
              <div className="flex items-center gap-4 min-w-0">
                <span className="w-24 shrink-0 text-xs text-text-muted tabular-nums">
                  {item.timeLabel}
                </span>
                <span className="truncate text-text-primary">
                  {item.description}
                </span>
              </div>
              <StatusBadge domain={item.domain} value={item.statusValue} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
