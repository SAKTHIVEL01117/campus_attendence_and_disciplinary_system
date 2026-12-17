"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { SEVERITY_SUGGESTIONS, type Severity } from "@campus/shared";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Textarea } from "@/components/ui/textarea";
import { DeadlineChip } from "@/components/issues/DeadlineChip";
import { EvidenceGallery, type EvidenceItem } from "@/components/issues/EvidenceGallery";
import { IssueTimeline, type TimelineAction } from "@/components/issues/IssueTimeline";
import { SeverityBadge } from "@/components/issues/SeverityBadge";
import { StatutoryNotice } from "@/components/issues/StatutoryNotice";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface IssueDetail {
  id: string;
  studentId: string;
  studentRegisterNo: string;
  sectionName: string;
  categoryName: string;
  severity: Severity;
  status: string;
  description: string;
  escalationLevel: number;
  version: number;
  dueAt: string | null;
  evidence: EvidenceItem[];
  actions: TimelineAction[];
}

export default function HodIssueDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [note, setNote] = React.useState("");
  const [conflict, setConflict] = React.useState(false);

  const query = useQuery({
    queryKey: ["issue", id],
    queryFn: () => apiFetch<IssueDetail>(`/issues/${id}`).then((r) => r.data),
  });

  const actMutation = useMutation({
    mutationFn: (action: "acknowledge" | "action_taken" | "dismiss") =>
      apiFetch(`/issues/${id}/actions`, {
        method: "POST",
        body: JSON.stringify({
          action,
          version: query.data?.version ?? 1,
          note: note || undefined,
        }),
      }),
    onSuccess: () => {
      setConflict(false);
      setNote("");
      toast.success("Issue updated.");
      qc.invalidateQueries({ queryKey: ["issue", id] });
    },
    onError: (e) => {
      if (e instanceof ApiClientError && e.status === 409 && e.code === "ISSUE_CONFLICT") {
        setConflict(true);
        return;
      }
      toast.error(e instanceof ApiClientError ? e.message : "Action failed.");
    },
  });

  const issue = query.data;
  if (!issue) {
    return <p className="text-sm text-text-muted">Loading issue...</p>;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Issue detail" />

      <div className="flex flex-wrap items-center gap-3">
        <SeverityBadge severity={issue.severity} />
        <StatusBadge domain="issue" value={issue.status} />
        <DeadlineChip
          dueAt={issue.dueAt}
          escalationLevel={issue.escalationLevel}
        />
      </div>

      {conflict ? (
        <div className="rounded-lg bg-warning-bg text-warning p-3 flex items-center justify-between gap-4 text-sm">
          <span>This issue was updated. Reload it.</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setConflict(false);
              query.refetch();
            }}
          >
            Reload
          </Button>
        </div>
      ) : null}

      {/ragging|harassment/i.test(issue.categoryName) ? (
        <StatutoryNotice />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card className="space-y-4">
            <CardHeader className="pb-0">
              <CardTitle>Report</CardTitle>
            </CardHeader>
            <div className="grid gap-4 sm:grid-cols-3 text-sm">
              <div>
                <p className="text-xs text-text-muted">Student</p>
                <p className="font-medium tabular-nums">
                  {issue.studentRegisterNo} · {issue.sectionName}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-muted">Category</p>
                <p className="font-medium">{issue.categoryName}</p>
              </div>
            </div>
            <p className="text-sm text-text-primary">{issue.description}</p>
            <EvidenceGallery items={issue.evidence} />
          </Card>

          <Card className="space-y-4">
            <CardHeader className="pb-0">
              <CardTitle>History</CardTitle>
            </CardHeader>
            <IssueTimeline actions={issue.actions} />
          </Card>
        </div>

        <Card className="space-y-4 h-fit">
          <CardHeader className="pb-0">
            <CardTitle>Take action</CardTitle>
          </CardHeader>

          <div className="rounded-lg bg-info-bg text-info p-3 text-xs">
            Suggested for {issue.severity}:{" "}
            {SEVERITY_SUGGESTIONS[issue.severity]}. You decide.
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary">
              Note to reporter and campus admin
            </label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Describe the action taken"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {issue.status === "raised" ? (
              <Button
                onClick={() => actMutation.mutate("acknowledge")}
                disabled={actMutation.isPending}
              >
                Acknowledge &amp; notify student
              </Button>
            ) : null}
            {issue.status === "awaiting_response" ||
            issue.status === "under_review" ? (
              <Button
                onClick={() => actMutation.mutate("action_taken")}
                disabled={actMutation.isPending}
              >
                Submit report
              </Button>
            ) : null}
            {issue.status === "raised" || issue.status === "under_review" ? (
              <Button
                variant="secondary"
                onClick={() => actMutation.mutate("dismiss")}
                disabled={actMutation.isPending}
              >
                Dismiss
              </Button>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
