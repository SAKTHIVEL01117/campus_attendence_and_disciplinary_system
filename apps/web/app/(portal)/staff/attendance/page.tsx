"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface SessionHistoryRow {
  id: string;
  date: string;
  sectionName: string;
  subjectCode: string;
  subjectName: string;
  status: string;
}

export default function StaffHistoryPage() {
  const [cursor, setCursor] = React.useState<string | undefined>();
  const [sessionId, setSessionId] = React.useState("");
  const [studentId, setStudentId] = React.useState("");
  const [requestedStatus, setRequestedStatus] = React.useState("present");
  const [reason, setReason] = React.useState("");

  const query = useQuery({
    queryKey: ["sessions", "history", cursor],
    queryFn: () =>
      apiFetch<SessionHistoryRow[]>(
        `/sessions/history?limit=20${cursor ? `&cursor=${cursor}` : ""}`
      ),
  });

  const corrMutation = useMutation({
    mutationFn: () =>
      apiFetch("/attendance/corrections", {
        method: "POST",
        body: JSON.stringify({ sessionId, studentId, requestedStatus, reason }),
      }),
    onSuccess: () => {
      toast.success("Correction sent to HOD.");
      setStudentId("");
      setReason("");
    },
    onError: (e) => {
      toast.error(e instanceof ApiClientError ? e.message : "Failed to submit.");
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance history" subtitle="Past class sessions" />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Past sessions</CardTitle>
          </CardHeader>
          <DataTable
            data={query.data?.data ?? []}
            isLoading={query.isLoading}
            onRetry={() => query.refetch()}
            columns={[
              { header: "Date", accessorKey: "date" },
              { header: "Section", accessorKey: "sectionName" },
              {
                header: "Subject",
                cell: ({ row }) =>
                  `${row.original.subjectCode} · ${row.original.subjectName}`,
              },
              {
                header: "Status",
                cell: ({ row }) => (
                  <StatusBadge
                    domain="attendance"
                    value={row.original.status === "submitted" ? "present" : "not_marked"}
                  />
                ),
              },
              {
                header: "Open",
                cell: ({ row }) => (
                  <Link
                    href={`/staff/sessions/${row.original.id}`}
                    className="text-primary hover:underline text-xs font-medium"
                  >
                    View
                  </Link>
                ),
              },
            ]}
            pagination={
              query.data?.pagination
                ? {
                    hasPrev: Boolean(query.data.pagination.prevCursor),
                    hasNext: Boolean(query.data.pagination.nextCursor),
                    onPrev: () =>
                      setCursor(query.data?.pagination?.prevCursor ?? undefined),
                    onNext: () =>
                      setCursor(query.data?.pagination?.nextCursor ?? undefined),
                  }
                : undefined
            }
          />
        </Card>

        <Card className="space-y-4 h-fit">
          <CardHeader className="pb-0">
            <CardTitle>Request correction</CardTitle>
          </CardHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              corrMutation.mutate();
            }}
            className="space-y-3"
          >
            <Select
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              required
            >
              <option value="">Select submitted session</option>
              {(query.data?.data ?? [])
                .filter((s) => s.status === "submitted")
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.date} · {s.sectionName} · {s.subjectCode}
                  </option>
                ))}
            </Select>
            <Input
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="Student ID"
              required
            />
            <Select
              value={requestedStatus}
              onChange={(e) => setRequestedStatus(e.target.value)}
            >
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="on_duty">On duty</option>
              <option value="absent">Absent</option>
            </Select>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (minimum 10 characters)"
              minLength={10}
              required
            />
            <Button
              type="submit"
              className="w-full"
              disabled={corrMutation.isPending}
            >
              Send to HOD
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
