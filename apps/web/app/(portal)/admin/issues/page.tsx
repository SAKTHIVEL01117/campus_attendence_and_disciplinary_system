"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface IssueRow {
  id: string;
  departmentCode: string;
  categoryName: string;
  status: string;
  escalationLevel: number;
  version: number;
}

export default function AdminIssueDeskPage() {
  const qc = useQueryClient();
  const [cursor, setCursor] = React.useState<string | undefined>();
  const [selected, setSelected] = React.useState<IssueRow | null>(null);
  const [decision, setDecision] = React.useState<"upheld" | "changed">("upheld");
  const [note, setNote] = React.useState("");

  const query = useQuery({
    queryKey: ["admin", "issues", cursor],
    queryFn: () =>
      apiFetch<IssueRow[]>(
        `/issues?limit=20${cursor ? `&cursor=${cursor}` : ""}`
      ),
  });

  const decideMutation = useMutation({
    mutationFn: () => {
      if (!selected) throw new Error("Select an appealed issue.");
      return apiFetch(`/issues/${selected.id}/appeal-decision`, {
        method: "POST",
        body: JSON.stringify({
          version: selected.version,
          decision,
          note,
        }),
      });
    },
    onSuccess: () => {
      toast.success("Appeal decision recorded.");
      setSelected(null);
      setNote("");
      qc.invalidateQueries({ queryKey: ["admin", "issues"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Issue desk" />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Cases</CardTitle>
          </CardHeader>
          <DataTable
            data={query.data?.data ?? []}
            isLoading={query.isLoading}
            pagination={{
              hasPrev: Boolean(query.data?.pagination?.prevCursor),
              hasNext: Boolean(query.data?.pagination?.nextCursor),
              onPrev: () => setCursor(query.data?.pagination?.prevCursor ?? undefined),
              onNext: () => setCursor(query.data?.pagination?.nextCursor ?? undefined),
            }}
            columns={[
              { header: "Dept", accessorKey: "departmentCode" },
              { header: "Reason", accessorKey: "categoryName" },
              {
                header: "Flag",
                cell: ({ row }) =>
                  row.original.status === "appealed" ? (
                    <StatusBadge domain="issue" value="appealed" />
                  ) : row.original.escalationLevel > 0 ? (
                    <StatusBadge domain="flag" value="escalated" />
                  ) : (
                    <StatusBadge domain="issue" value={row.original.status} />
                  ),
              },
              {
                header: "Action",
                cell: ({ row }) =>
                  row.original.status === "appealed" ? (
                    <Button
                      size="sm"
                      onClick={() => setSelected(row.original)}
                    >
                      Decide
                    </Button>
                  ) : null,
              },
            ]}
          />
        </Card>

        <Card className="space-y-4 h-fit">
          <CardHeader className="pb-0">
            <CardTitle>Decide appeal</CardTitle>
          </CardHeader>
          {selected ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                decideMutation.mutate();
              }}
              className="space-y-3"
            >
              <p className="text-xs text-text-muted">
                {selected.departmentCode} · {selected.categoryName}
              </p>
              <Select
                value={decision}
                onChange={(e) =>
                  setDecision(e.target.value as "upheld" | "changed")
                }
              >
                <option value="upheld">Upheld</option>
                <option value="changed">Changed</option>
              </Select>
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Minimum 20 characters"
                minLength={20}
                required
              />
              <Button
                type="submit"
                className="w-full"
                disabled={decideMutation.isPending}
              >
                Record decision
              </Button>
              <p className="text-xs text-text-muted">
                You cannot decide an appeal on your own action.
              </p>
            </form>
          ) : (
            <p className="text-xs text-text-muted">
              Select an appealed case from the table to record a decision.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
