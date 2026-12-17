"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface CardRow {
  id: string;
  registerNo: string;
  studentName: string;
  barcodeValue: string;
  status: string;
}

export default function AdminCardsPage() {
  const qc = useQueryClient();
  const [cursor, setCursor] = React.useState<string | undefined>();
  const [studentId, setStudentId] = React.useState("");
  const [barcodeValue, setBarcodeValue] = React.useState("");

  const cardsQuery = useQuery({
    queryKey: ["cards", cursor],
    queryFn: () =>
      apiFetch<CardRow[]>(
        `/cards?limit=20${cursor ? `&cursor=${cursor}` : ""}`
      ),
  });

  const linkCard = useMutation({
    mutationFn: () =>
      apiFetch("/cards", {
        method: "POST",
        body: JSON.stringify({ studentId, barcodeValue }),
      }),
    onSuccess: () => {
      toast.success("Card linked.");
      setStudentId("");
      setBarcodeValue("");
      qc.invalidateQueries({ queryKey: ["cards"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  const blockCard = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/cards/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "blocked", reason: "Blocked by admin" }),
      }),
    onSuccess: () => {
      toast.success("Card blocked.");
      qc.invalidateQueries({ queryKey: ["cards"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Cards" subtitle="Link, block, and reissue ID cards" />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Card register</CardTitle>
          </CardHeader>
          <DataTable
            data={cardsQuery.data?.data ?? []}
            isLoading={cardsQuery.isLoading}
            pagination={{
              hasPrev: Boolean(cardsQuery.data?.pagination?.prevCursor),
              hasNext: Boolean(cardsQuery.data?.pagination?.nextCursor),
              onPrev: () =>
                setCursor(cardsQuery.data?.pagination?.prevCursor ?? undefined),
              onNext: () =>
                setCursor(cardsQuery.data?.pagination?.nextCursor ?? undefined),
            }}
            columns={[
              { header: "Student", accessorKey: "registerNo" },
              { header: "Name", accessorKey: "studentName" },
              {
                header: "Status",
                cell: ({ row }) => (
                  <StatusBadge domain="card" value={row.original.status} />
                ),
              },
              {
                header: "Action",
                cell: ({ row }) =>
                  row.original.status === "active" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => blockCard.mutate(row.original.id)}
                    >
                      Block
                    </Button>
                  ) : null,
              },
            ]}
          />
        </Card>

        <Card className="space-y-4">
          <CardHeader className="pb-0">
            <CardTitle>Link barcode</CardTitle>
          </CardHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              linkCard.mutate();
            }}
            className="space-y-3"
          >
            <Input
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="Student ID"
              required
            />
            <Input
              value={barcodeValue}
              onChange={(e) => setBarcodeValue(e.target.value)}
              placeholder="Scan the card barcode"
              required
            />
            <Button
              type="submit"
              className="w-full"
              disabled={linkCard.isPending}
            >
              Link card
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
