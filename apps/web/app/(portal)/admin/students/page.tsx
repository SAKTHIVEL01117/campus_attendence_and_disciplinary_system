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
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface StudentRow {
  id: string;
  registerNo: string;
  name: string;
  departmentCode: string;
  sectionName: string;
  status: string;
}

export default function AdminStudentsPage() {
  const qc = useQueryClient();
  const [cursor, setCursor] = React.useState<string | undefined>();
  const [q, setQ] = React.useState("");
  const [csv, setCsv] = React.useState("");
  const [importOpen, setImportOpen] = React.useState(false);
  const [importErrors, setImportErrors] = React.useState<
    Array<{ row: number; message: string }>
  >([]);

  const studentsQuery = useQuery({
    queryKey: ["students", cursor, q],
    queryFn: () =>
      apiFetch<StudentRow[]>(
        `/students?limit=20${cursor ? `&cursor=${cursor}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`
      ),
  });

  const importMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        imported: number;
        skippedDuplicates: number;
        errors: Array<{ row: number; message: string }>;
      }>("/students/import", {
        method: "POST",
        body: JSON.stringify({ csv }),
      }),
    onSuccess: (res) => {
      setImportErrors(res.data.errors);
      toast.success(
        `Imported ${res.data.imported}, skipped ${res.data.skippedDuplicates}.`
      );
      qc.invalidateQueries({ queryKey: ["students"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Import failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        actions={
          <Button
            variant="secondary"
            onClick={() => setImportOpen((v) => !v)}
          >
            Import CSV
          </Button>
        }
      />

      {importOpen ? (
        <Card className="space-y-3">
          <CardHeader className="pb-0">
            <CardTitle>CSV import</CardTitle>
          </CardHeader>
          <p className="text-xs text-text-muted">
            Header: register_no,name,department_code,batch_year,section_name,parent_phone
          </p>
          <Textarea
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            placeholder="register_no,name,department_code,batch_year,section_name,parent_phone"
          />
          <Button
            onClick={() => importMutation.mutate()}
            disabled={importMutation.isPending}
          >
            Run import
          </Button>
          {importErrors.length > 0 ? (
            <ul className="space-y-1 text-xs text-danger">
              {importErrors.map((e, idx) => (
                <li key={idx}>
                  Row {e.row}: {e.message}
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      ) : null}

      <Card className="space-y-4">
        <div className="max-w-sm">
          <Input
            value={q}
            onChange={(e) => {
              setCursor(undefined);
              setQ(e.target.value);
            }}
            placeholder="Search name or register number"
          />
        </div>

        <DataTable
          data={studentsQuery.data?.data ?? []}
          isLoading={studentsQuery.isLoading}
          pagination={{
            hasPrev: Boolean(studentsQuery.data?.pagination?.prevCursor),
            hasNext: Boolean(studentsQuery.data?.pagination?.nextCursor),
            onPrev: () =>
              setCursor(studentsQuery.data?.pagination?.prevCursor ?? undefined),
            onNext: () =>
              setCursor(studentsQuery.data?.pagination?.nextCursor ?? undefined),
          }}
          columns={[
            { header: "Register no.", accessorKey: "registerNo" },
            { header: "Name", accessorKey: "name" },
            {
              header: "Dept · Section",
              cell: ({ row }) =>
                `${row.original.departmentCode} · ${row.original.sectionName}`,
            },
            {
              header: "Status",
              cell: ({ row }) => (
                <StatusBadge
                  domain="card"
                  value={row.original.status === "active" ? "active" : "blocked"}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
