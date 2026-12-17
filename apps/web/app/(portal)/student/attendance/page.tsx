"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { AttendanceBar } from "@/components/attendance/AttendanceBar";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";

interface AttendanceMe {
  thresholdPct: number;
  subjects: Array<{
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    academicYear: string;
    held: number;
    attended: number;
  }>;
}

export default function StudentAttendancePage() {
  const att = useQuery({
    queryKey: ["attendance", "me"],
    queryFn: () => apiFetch<AttendanceMe>("/attendance/me").then((r) => r.data),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        subtitle={`Minimum required: ${att.data?.thresholdPct ?? 75}%`}
      />

      <Card>
        <CardHeader>
          <CardTitle>By subject</CardTitle>
        </CardHeader>
        {att.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : att.isError ? (
          <ErrorState
            message="Unable to load attendance."
            onRetry={() => att.refetch()}
          />
        ) : (att.data?.subjects ?? []).length === 0 ? (
          <EmptyState title="No attendance recorded yet" />
        ) : (
          <div className="space-y-4">
            {(att.data?.subjects ?? []).map((s) => (
              <div
                key={`${s.subjectId}-${s.academicYear}`}
                className="space-y-1.5 border-b border-border pb-3 last:border-b-0"
              >
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-text-primary">
                    {s.subjectCode} · {s.subjectName}
                  </span>
                  <span className="text-xs text-text-muted tabular-nums">
                    {s.attended} / {s.held} ({s.academicYear})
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
        )}
      </Card>
    </div>
  );
}
