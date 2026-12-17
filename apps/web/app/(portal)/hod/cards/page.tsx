"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { formatKolkataDateTime } from "@/lib/utils";

interface HeldCardRow {
  custodyId: string;
  cardId: string;
  registerNo: string;
  sectionName: string;
  heldAt: string;
  dueAt: string;
}

export default function HodHeldCardsPage() {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ["hod", "held-cards"],
    queryFn: () =>
      apiFetch<HeldCardRow[]>("/cards/held").then((r) => r.data),
  });

  const releaseMutation = useMutation({
    mutationFn: (cardId: string) =>
      apiFetch(`/cards/${cardId}/release`, {
        method: "POST",
        body: JSON.stringify({ reason: "Released by HOD" }),
      }),
    onSuccess: () => {
      toast.success("Card released.");
      qc.invalidateQueries({ queryKey: ["hod", "held-cards"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Held cards"
        subtitle="Maximum hold: 3 working days"
      />
      <Card>
        <CardHeader>
          <CardTitle>Cards in custody</CardTitle>
        </CardHeader>
        <DataTable
          data={query.data ?? []}
          isLoading={query.isLoading}
          columns={[
            {
              header: "Student",
              cell: ({ row }) => (
                <span className="tabular-nums">{row.original.registerNo}</span>
              ),
            },
            { header: "Section", accessorKey: "sectionName" },
            {
              header: "Held on",
              cell: ({ row }) => formatKolkataDateTime(row.original.heldAt),
            },
            {
              header: "Release by",
              cell: ({ row }) => formatKolkataDateTime(row.original.dueAt),
            },
            {
              header: "Status",
              cell: ({ row }) => {
                const overdue =
                  new Date(row.original.dueAt).getTime() < Date.now();
                return overdue ? (
                  <StatusBadge domain="flag" value="overdue" />
                ) : (
                  <StatusBadge domain="card" value="held" />
                );
              },
            },
            {
              header: "Action",
              cell: ({ row }) => (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => releaseMutation.mutate(row.original.cardId)}
                >
                  Release
                </Button>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
