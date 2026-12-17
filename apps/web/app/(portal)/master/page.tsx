"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { StatCard } from "@/components/dashboard/StatCard";
import { apiFetch } from "@/lib/api-client";
import { formatKolkataDateTime } from "@/lib/utils";

interface Campus {
  id: string;
  code: string;
  name: string;
}

interface AuditEntry {
  id: string;
  actorLoginId: string | null;
  action: string;
  entity: string;
  reason: string | null;
  createdAt: string;
}

export default function MasterOverviewPage() {
  const campusesQuery = useQuery({
    queryKey: ["org", "campuses"],
    queryFn: () => apiFetch<Campus[]>("/org/campuses").then((r) => r.data),
  });

  const auditQuery = useQuery({
    queryKey: ["audit", "overview"],
    queryFn: () => apiFetch<AuditEntry[]>("/audit?limit=10").then((r) => r.data),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" subtitle="Both campuses" />

      <div className="grid gap-6 md:grid-cols-2">
        {(campusesQuery.data ?? []).map((campus) => (
          <StatCard
            key={campus.id}
            label={campus.name}
            value={campus.code}
            hint="Active campus"
            hintTone="success"
          />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent audit entries</CardTitle>
        </CardHeader>
        <DataTable
          data={auditQuery.data ?? []}
          isLoading={auditQuery.isLoading}
          columns={[
            {
              header: "Time",
              accessorKey: "createdAt",
              cell: ({ row }) => (
                <span className="tabular-nums text-xs text-text-muted">
                  {formatKolkataDateTime(row.original.createdAt)}
                </span>
              ),
            },
            {
              header: "Actor",
              accessorKey: "actorLoginId",
              cell: ({ row }) => row.original.actorLoginId ?? "—",
            },
            { header: "Action", accessorKey: "action" },
            {
              header: "Detail",
              accessorKey: "reason",
              cell: ({ row }) => row.original.reason ?? row.original.entity,
            },
          ]}
        />
      </Card>
    </div>
  );
}
