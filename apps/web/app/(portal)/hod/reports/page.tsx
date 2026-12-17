"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatCard } from "@/components/dashboard/StatCard";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";

interface DisciplineReport {
  total: number;
  openCount: number;
  escalatedCount: number;
  byDay: Array<{ label: string; count: number }>;
  repeatCases: Array<{
    studentId: string;
    registerNo: string;
    studentName: string;
    count: number;
  }>;
}

export default function HodReportsPage() {
  const report = useQuery({
    queryKey: ["reports", "discipline", "hod"],
    queryFn: () =>
      apiFetch<DisciplineReport>("/reports/discipline").then((r) => r.data),
  });

  if (report.isLoading) return <Skeleton className="h-64 w-full" />;
  if (report.isError || !report.data) {
    return (
      <ErrorState
        message="Unable to load department reports."
        onRetry={() => report.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle="Department trends and repeat cases" />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total issues" value={report.data.total} />
        <StatCard label="Open" value={report.data.openCount} />
        <StatCard label="Escalated" value={report.data.escalatedCount} />
      </div>

      <ChartCard
        title="Issues per week"
        data={report.data.byDay.map((d) => ({ label: d.label, value: d.count }))}
        valueLabel="Issues"
      />

      <Card>
        <CardHeader>
          <CardTitle>Repeat cases (2+ issues)</CardTitle>
        </CardHeader>
        {report.data.repeatCases.length === 0 ? (
          <EmptyState title="No repeat cases" />
        ) : (
          <ul className="divide-y divide-border text-sm">
            {report.data.repeatCases.map((rc) => (
              <li
                key={rc.studentId}
                className="py-3 flex items-center justify-between"
              >
                <div>
                  <p className="font-medium text-text-primary">{rc.studentName}</p>
                  <p className="text-xs text-text-muted tabular-nums">
                    {rc.registerNo}
                  </p>
                </div>
                <span className="font-semibold text-danger tabular-nums">
                  {rc.count} issues
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
