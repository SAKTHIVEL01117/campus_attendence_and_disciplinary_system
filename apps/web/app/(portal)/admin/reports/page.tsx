"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";

interface AttendanceReport {
  thresholdPct: number;
  departments: Array<{
    departmentCode: string;
    campusCode: string;
    held: number;
    attended: number;
    pct: number;
    shortageCount: number;
  }>;
}

export default function AdminReportsPage() {
  const report = useQuery({
    queryKey: ["reports", "attendance", "admin"],
    queryFn: () =>
      apiFetch<AttendanceReport>("/reports/attendance").then((r) => r.data),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        subtitle="Department comparison and export"
        actions={
          <a
            href="/api/v1/reports/attendance?format=csv"
            download="attendance-report.csv"
            className="inline-flex items-center justify-center rounded-md border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-text-primary hover:bg-surface-secondary"
          >
            Export CSV
          </a>
        }
      />

      {report.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : report.isError || !report.data ? (
        <ErrorState
          message="Unable to load campus reports."
          onRetry={() => report.refetch()}
        />
      ) : (
        <>
          <ChartCard
            title="Attendance % by department"
            subtitle={`Minimum threshold: ${report.data.thresholdPct}%`}
            data={report.data.departments.map((d) => ({
              label: d.departmentCode,
              value: d.pct,
            }))}
            valueLabel="Attendance %"
          />

          <Card>
            <CardHeader>
              <CardTitle>Department breakdown</CardTitle>
            </CardHeader>
            {report.data.departments.length === 0 ? (
              <EmptyState title="No summary data yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
                    <tr>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Held</th>
                      <th className="px-4 py-3">Attended</th>
                      <th className="px-4 py-3">Attendance %</th>
                      <th className="px-4 py-3">Shortage rows</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.data.departments.map((d) => (
                      <tr key={d.departmentCode} className="hover:bg-surface-secondary">
                        <td className="px-4 py-3 font-medium">{d.departmentCode}</td>
                        <td className="px-4 py-3 tabular-nums">{d.held}</td>
                        <td className="px-4 py-3 tabular-nums">{d.attended}</td>
                        <td className="px-4 py-3 tabular-nums">{d.pct}%</td>
                        <td className="px-4 py-3 tabular-nums">{d.shortageCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
