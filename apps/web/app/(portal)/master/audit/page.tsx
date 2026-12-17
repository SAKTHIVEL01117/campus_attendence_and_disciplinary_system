"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { apiFetch } from "@/lib/api-client";
import { formatKolkataDateTime } from "@/lib/utils";

interface AuditEntry {
  id: string;
  actorLoginId: string | null;
  action: string;
  entity: string;
  reason: string | null;
  createdAt: string;
}

export default function MasterAuditPage() {
  const [cursor, setCursor] = React.useState<string | undefined>();

  const auditQuery = useQuery({
    queryKey: ["audit", cursor],
    queryFn: () =>
      apiFetch<AuditEntry[]>(
        `/audit?limit=20${cursor ? `&cursor=${cursor}` : ""}`
      ),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit"
        subtitle="Entries cannot be edited here"
        actions={
          <a
            href="/api/v1/audit/export"
            download="audit-export.csv"
            className="inline-flex items-center justify-center rounded-md border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-text-primary hover:bg-surface-secondary"
          >
            Export
          </a>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Audit log</CardTitle>
        </CardHeader>
        <DataTable
          data={auditQuery.data?.data ?? []}
          isLoading={auditQuery.isLoading}
          pagination={{
            hasPrev: Boolean(auditQuery.data?.pagination?.prevCursor),
            hasNext: Boolean(auditQuery.data?.pagination?.nextCursor),
            onPrev: () =>
              setCursor(auditQuery.data?.pagination?.prevCursor ?? undefined),
            onNext: () =>
              setCursor(auditQuery.data?.pagination?.nextCursor ?? undefined),
          }}
          columns={[
            {
              header: "Time",
              cell: ({ row }) => (
                <span className="tabular-nums text-xs text-text-muted">
                  {formatKolkataDateTime(row.original.createdAt)}
                </span>
              ),
            },
            {
              header: "Actor",
              cell: ({ row }) => row.original.actorLoginId ?? "—",
            },
            { header: "Action", accessorKey: "action" },
            {
              header: "Detail",
              cell: ({ row }) => row.original.reason ?? row.original.entity,
            },
          ]}
        />
      </Card>
    </div>
  );
}
