"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { DeadlineChip } from "@/components/issues/DeadlineChip";
import { SeverityBadge } from "@/components/issues/SeverityBadge";
import { apiFetch } from "@/lib/api-client";

interface IssueRow {
  id: string;
  studentRegisterNo: string;
  categoryName: string;
  severity: string;
  status: string;
  escalationLevel: number;
  dueAt: string | null;
}

export default function HodDashboardPage() {
  const router = useRouter();
  const [cursor, setCursor] = React.useState<string | undefined>();

  const query = useQuery({
    queryKey: ["hod", "issues", cursor],
    queryFn: () =>
      apiFetch<IssueRow[]>(
        `/issues?limit=20${cursor ? `&cursor=${cursor}` : ""}`
      ),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" />
      <Card>
        <CardHeader>
          <CardTitle>Issues needing action</CardTitle>
        </CardHeader>
        <DataTable
          data={query.data?.data ?? []}
          isLoading={query.isLoading}
          onRowClick={(row) => router.push(`/hod/issues/${row.id}`)}
          pagination={{
            hasPrev: Boolean(query.data?.pagination?.prevCursor),
            hasNext: Boolean(query.data?.pagination?.nextCursor),
            onPrev: () => setCursor(query.data?.pagination?.prevCursor ?? undefined),
            onNext: () => setCursor(query.data?.pagination?.nextCursor ?? undefined),
          }}
          columns={[
            {
              header: "Student",
              cell: ({ row }) => (
                <span className="tabular-nums">
                  {row.original.studentRegisterNo}
                </span>
              ),
            },
            { header: "Category", accessorKey: "categoryName" },
            {
              header: "Severity",
              cell: ({ row }) => <SeverityBadge severity={row.original.severity} />,
            },
            {
              header: "Status",
              cell: ({ row }) => (
                <StatusBadge domain="issue" value={row.original.status} />
              ),
            },
            {
              header: "Deadline",
              cell: ({ row }) => (
                <DeadlineChip
                  dueAt={row.original.dueAt}
                  escalationLevel={row.original.escalationLevel}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
