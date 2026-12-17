"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { AttendanceBar } from "@/components/attendance/AttendanceBar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ReasonDialog } from "@/components/ui/ReasonDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface DeptRow {
  studentId: string;
  registerNo: string;
  name: string;
  sectionName: string;
  subjectCode: string;
  held: number;
  attended: number;
}

interface CorrectionRow {
  id: string;
  sessionId: string;
  studentId: string;
  requestedStatus: string;
  reason: string;
  decision: string | null;
}

export default function HodAttendancePage() {
  const qc = useQueryClient();
  const [selectedCorrection, setSelectedCorrection] = React.useState<{
    id: string;
    decision: "approved" | "rejected";
  } | null>(null);

  const dept = useQuery({
    queryKey: ["attendance", "department"],
    queryFn: () =>
      apiFetch<{ thresholdPct: number; rows: DeptRow[] }>(
        "/attendance/department"
      ).then((r) => r.data),
  });
  const corrections = useQuery({
    queryKey: ["attendance", "corrections"],
    queryFn: () =>
      apiFetch<CorrectionRow[]>("/attendance/corrections").then((r) => r.data),
  });

  const decideMutation = useMutation({
    mutationFn: ({
      id,
      decision,
      reason,
    }: {
      id: string;
      decision: "approved" | "rejected";
      reason: string;
    }) =>
      apiFetch(`/attendance/corrections/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ decision, reason }),
      }),
    onSuccess: () => {
      toast.success("Correction updated.");
      setSelectedCorrection(null);
      qc.invalidateQueries({ queryKey: ["attendance"] });
    },
    onError: (e) => {
      toast.error(e instanceof ApiClientError ? e.message : "Failed.");
    },
  });

  const threshold = dept.data?.thresholdPct ?? 75;
  const pendingCorrections = (corrections.data ?? []).filter((c) => !c.decision);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Department attendance"
        subtitle={`Configured threshold: ${threshold}%`}
      />

      <Card>
        <CardHeader>
          <CardTitle>Pending correction requests</CardTitle>
        </CardHeader>
        {pendingCorrections.length === 0 ? (
          <EmptyState title="No pending corrections" />
        ) : (
          <ul className="divide-y divide-border">
            {pendingCorrections.map((c) => (
              <li
                key={c.id}
                className="py-3 flex items-center justify-between gap-4 text-sm"
              >
                <div>
                  <p className="font-medium text-text-primary">
                    Requested: {c.requestedStatus}
                  </p>
                  <p className="text-xs text-text-secondary">{c.reason}</p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      setSelectedCorrection({ id: c.id, decision: "approved" })
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setSelectedCorrection({ id: c.id, decision: "rejected" })
                    }
                  >
                    Reject
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Student subject summary</CardTitle>
        </CardHeader>
        {dept.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : dept.isError ? (
          <ErrorState
            message="Unable to load department attendance."
            onRetry={() => dept.refetch()}
          />
        ) : (dept.data?.rows ?? []).length === 0 ? (
          <EmptyState title="No attendance summary rows yet" />
        ) : (
          <div className="space-y-3">
            {(dept.data?.rows ?? []).map((r) => (
              <div
                key={`${r.studentId}-${r.subjectCode}`}
                className="grid gap-2 md:grid-cols-3 items-center border-b border-border pb-2 text-sm"
              >
                <div>
                  <p className="font-medium text-text-primary">{r.name}</p>
                  <p className="text-xs text-text-muted tabular-nums">
                    {r.registerNo} · {r.sectionName}
                  </p>
                </div>
                <span className="text-text-secondary">{r.subjectCode}</span>
                <AttendanceBar
                  held={r.held}
                  attended={r.attended}
                  thresholdPct={threshold}
                />
              </div>
            ))}
          </div>
        )}
      </Card>

      <ReasonDialog
        open={Boolean(selectedCorrection)}
        title={
          selectedCorrection?.decision === "approved"
            ? "Approve correction"
            : "Reject correction"
        }
        description="This decision is logged to the audit log."
        minLength={10}
        isPending={decideMutation.isPending}
        onCancel={() => setSelectedCorrection(null)}
        onConfirm={(reason) => {
          if (selectedCorrection) {
            decideMutation.mutate({ ...selectedCorrection, reason });
          }
        }}
      />
    </div>
  );
}
