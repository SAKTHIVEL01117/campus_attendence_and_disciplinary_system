"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Textarea } from "@/components/ui/textarea";
import { SeverityBadge } from "@/components/issues/SeverityBadge";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface IssueRow {
  id: string;
  categoryName: string;
  severity: string;
  status: string;
  version: number;
}

export default function StudentIssuesPage() {
  const qc = useQueryClient();
  const [selected, setSelected] = React.useState<IssueRow | null>(null);
  const [note, setNote] = React.useState("");

  const query = useQuery({
    queryKey: ["student", "issues"],
    queryFn: () => apiFetch<IssueRow[]>("/issues?limit=20").then((r) => r.data),
  });

  const replyMutation = useMutation({
    mutationFn: () => {
      if (!selected) throw new Error("Select an issue.");
      const endpoint =
        selected.status === "closed"
          ? `/issues/${selected.id}/appeal`
          : `/issues/${selected.id}/response`;
      return apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify({ version: selected.version, note }),
      });
    },
    onSuccess: () => {
      toast.success("Submitted.");
      setSelected(null);
      setNote("");
      qc.invalidateQueries({ queryKey: ["student", "issues"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Issues" />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Your issues</CardTitle>
          </CardHeader>
          <DataTable
            data={query.data ?? []}
            isLoading={query.isLoading}
            onRowClick={(row) => setSelected(row)}
            columns={[
              { header: "Category", accessorKey: "categoryName" },
              {
                header: "Severity",
                cell: ({ row }) => <SeverityBadge severity={row.original.severity} />,
              },
              {
                header: "Status",
                cell: ({ row }) => (
                  <StatusBadge domain="issue" value={row.original.status} />
                ),
              },
            ]}
          />
        </Card>

        <Card className="space-y-4 h-fit">
          <CardHeader className="pb-0">
            <CardTitle>
              {selected?.status === "closed" ? "Submit appeal" : "Your reply"}
            </CardTitle>
          </CardHeader>
          {selected &&
          (selected.status === "awaiting_response" ||
            selected.status === "closed") ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                replyMutation.mutate();
              }}
              className="space-y-3"
            >
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Explain what happened"
                required
              />
              <Button
                type="submit"
                className="w-full"
                disabled={replyMutation.isPending}
              >
                {selected.status === "closed" ? "Submit appeal" : "Send reply"}
              </Button>
              <p className="text-xs text-text-muted">
                After closure you can appeal within 7 days.
              </p>
            </form>
          ) : (
            <p className="text-xs text-text-muted">
              Select an issue awaiting your reply or eligible for appeal.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
