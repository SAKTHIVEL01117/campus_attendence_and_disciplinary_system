"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatCard } from "@/components/dashboard/StatCard";
import { AttendanceBar } from "@/components/attendance/AttendanceBar";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";

interface AttendanceMe {
  thresholdPct: number;
  subjects: Array<{
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    held: number;
    attended: number;
  }>;
}

export default function StudentDashboardPage() {
  const att = useQuery({
    queryKey: ["attendance", "me"],
    queryFn: () => apiFetch<AttendanceMe>("/attendance/me").then((r) => r.data),
  });
  const issues = useQuery({
    queryKey: ["issues", "student-summary"],
    queryFn: () =>
      apiFetch<Array<{ status: string }>>("/issues?limit=20").then((r) => r.data),
  });

  if (att.isLoading) return <Skeleton className="h-48 w-full" />;
  if (att.isError) {
    return (
      <ErrorState
        message="Unable to load student dashboard."
        onRetry={() => att.refetch()}
      />
    );
  }

  const subjects = att.data?.subjects ?? [];
  const totalHeld = subjects.reduce((acc, s) => acc + s.held, 0);
  const totalAttended = subjects.reduce((acc, s) => acc + s.attended, 0);
  const overallPct =
    totalHeld > 0 ? Math.round((totalAttended / totalHeld) * 100) : 100;
  const openIssues = (issues.data ?? []).filter(
    (i) => i.status !== "closed" && i.status !== "dismissed"
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" subtitle="Your attendance and discipline summary" />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Overall attendance"
          value={`${overallPct}%`}
          hint={`${totalAttended} / ${totalHeld} classes`}
        />
        <StatCard label="Open issues" value={openIssues} />
        <StatCard
          label="Required minimum"
          value={`${att.data?.thresholdPct ?? 75}%`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Subject breakdown</CardTitle>
        </CardHeader>
        <div className="space-y-3">
          {subjects.map((s) => (
            <div key={s.subjectId} className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="font-medium text-text-primary">
                  {s.subjectCode} · {s.subjectName}
                </span>
                <span className="text-xs text-text-muted tabular-nums">
                  {s.attended}/{s.held}
                </span>
              </div>
              <AttendanceBar
                held={s.held}
                attended={s.attended}
                thresholdPct={att.data?.thresholdPct ?? 75}
              />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
