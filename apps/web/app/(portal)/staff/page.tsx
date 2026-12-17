"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface TodaySlot {
  slotId: string;
  sectionName: string;
  subjectCode: string;
  subjectName: string;
  startTime: string;
  endTime: string;
  sessionId: string | null;
  status: string;
}

export default function StaffTodayPage() {
  const router = useRouter();
  const today = useQuery({
    queryKey: ["sessions", "today"],
    queryFn: () => apiFetch<TodaySlot[]>("/sessions/today").then((r) => r.data),
  });

  const openMutation = useMutation({
    mutationFn: (slotId: string) =>
      apiFetch<{ id: string }>("/sessions", {
        method: "POST",
        body: JSON.stringify({ slotId }),
      }),
    onSuccess: (res) => {
      router.push(`/staff/sessions/${res.data.id}`);
    },
    onError: (e) => {
      toast.error(e instanceof ApiClientError ? e.message : "Could not open session.");
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Today" subtitle="Your scheduled classes" />

      {today.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : today.isError ? (
        <ErrorState message="Unable to load today's classes." onRetry={() => today.refetch()} />
      ) : (today.data ?? []).length === 0 ? (
        <EmptyState title="No classes scheduled today" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(today.data ?? []).map((slot) => (
            <Card key={slot.slotId} className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-text-primary">
                  {slot.subjectCode} · {slot.subjectName}
                </p>
                <p className="text-xs text-text-secondary tabular-nums">
                  {slot.sectionName} · {slot.startTime} – {slot.endTime}
                </p>
                <StatusBadge
                  domain="attendance"
                  value={slot.status === "submitted" ? "present" : "not_marked"}
                />
              </div>
              <Button
                variant={slot.status === "submitted" ? "secondary" : "primary"}
                disabled={openMutation.isPending}
                onClick={() => {
                  if (slot.sessionId) {
                    router.push(`/staff/sessions/${slot.sessionId}`);
                  } else {
                    openMutation.mutate(slot.slotId);
                  }
                }}
              >
                {slot.status === "submitted"
                  ? "View"
                  : slot.sessionId
                    ? "Continue"
                    : "Start scan"}
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
