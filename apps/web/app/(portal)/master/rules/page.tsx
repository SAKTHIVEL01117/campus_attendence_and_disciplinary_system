"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ReasonDialog } from "@/components/ui/ReasonDialog";
import { apiFetch, ApiClientError } from "@/lib/api-client";

export default function MasterRulesPage() {
  const qc = useQueryClient();
  const [reasonOpen, setReasonOpen] = React.useState(false);
  const [lateAfterDraft, setLateAfterDraft] = React.useState<string | null>(
    null
  );
  const [holdMaxDraft, setHoldMaxDraft] = React.useState<string | null>(null);
  const [thresholdDraft, setThresholdDraft] = React.useState<string | null>(
    null
  );

  const rulesQuery = useQuery({
    queryKey: ["org", "rules"],
    queryFn: () =>
      apiFetch<Record<string, string>>("/org/rules").then((r) => r.data),
  });

  const lateAfter =
    lateAfterDraft ?? rulesQuery.data?.late_after_minutes ?? "10";
  const holdMaxDays =
    holdMaxDraft ?? rulesQuery.data?.card_hold_max_working_days ?? "3";
  const thresholdPct =
    thresholdDraft ?? rulesQuery.data?.attendance_threshold_pct ?? "75";

  const saveRules = useMutation({
    mutationFn: (reason: string) =>
      apiFetch("/org/rules", {
        method: "PATCH",
        body: JSON.stringify({
          reason,
          settings: {
            late_after_minutes: lateAfter,
            card_hold_max_working_days: holdMaxDays,
            attendance_threshold_pct: thresholdPct,
          },
        }),
      }),
    onSuccess: () => {
      toast.success("Rules updated.");
      setReasonOpen(false);
      qc.invalidateQueries({ queryKey: ["org", "rules"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Rules" subtitle="Changes need a written reason" />

      <Card className="max-w-lg space-y-4">
        <CardHeader className="pb-0">
          <CardTitle>Deadlines and thresholds</CardTitle>
        </CardHeader>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <label className="text-sm text-text-secondary">
              Late after (minutes)
            </label>
            <Input
              className="w-28 tabular-nums"
              value={lateAfter}
              onChange={(e) => setLateAfterDraft(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <label className="text-sm text-text-secondary">
              Card hold max (working days)
            </label>
            <Input
              className="w-28 tabular-nums"
              value={holdMaxDays}
              onChange={(e) => setHoldMaxDraft(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <label className="text-sm text-text-secondary">
              Attendance threshold (%)
            </label>
            <Input
              className="w-28 tabular-nums"
              value={thresholdPct}
              onChange={(e) => setThresholdDraft(e.target.value)}
            />
          </div>
          <Button onClick={() => setReasonOpen(true)}>Save with reason</Button>
        </div>
      </Card>

      <ReasonDialog
        open={reasonOpen}
        title="Confirm rule change"
        description="Explain why these system thresholds are being changed."
        isPending={saveRules.isPending}
        onCancel={() => setReasonOpen(false)}
        onConfirm={(reason) => saveRules.mutate(reason)}
      />
    </div>
  );
}
