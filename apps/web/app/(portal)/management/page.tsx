"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatCard } from "@/components/dashboard/StatCard";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";

interface AttendanceReport {
  thresholdPct: number;
  campuses: Array<{
    campusCode: string;
    campusName: string;
    pct: number;
  }>;
}

interface DisciplineReport {
  total: number;
  openCount: number;
  escalatedCount: number;
  byDay: Array<{ label: string; count: number }>;
}

export default function ManagementDashboardPage() {
  const att = useQuery({
    queryKey: ["reports", "attendance", "management"],
    queryFn: () =>
      apiFetch<AttendanceReport>("/reports/attendance").then((r) => r.data),
  });
  const disc = useQuery({
    queryKey: ["reports", "discipline", "management"],
    queryFn: () =>
      apiFetch<DisciplineReport>("/reports/discipline").then((r) => r.data),
  });

  if (att.isLoading || disc.isLoading) return <Skeleton className="h-64 w-full" />;
  if (att.isError || disc.isError) {
    return (
      <ErrorState
        message="Unable to load management dashboard."
        onRetry={() => {
          att.refetch();
          disc.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Management"
        subtitle="Read-only comparison across both campuses"
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(att.data?.campuses ?? []).map((c) => (
          <StatCard
            key={c.campusCode}
            label={`${c.campusName} attendance`}
            value={`${c.pct}%`}
          />
        ))}
        <StatCard label="Total issues" value={disc.data?.total ?? 0} />
        <StatCard
          label="Escalated issues"
          value={disc.data?.escalatedCount ?? 0}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title="Campus attendance comparison"
          data={(att.data?.campuses ?? []).map((c) => ({
            label: c.campusName,
            value: c.pct,
          }))}
          valueLabel="Attendance %"
        />
        <ChartCard
          title="Discipline trend"
          data={(disc.data?.byDay ?? []).map((d) => ({
            label: d.label,
            value: d.count,
          }))}
          valueLabel="Issues"
        />
      </div>
    </div>
  );
}
