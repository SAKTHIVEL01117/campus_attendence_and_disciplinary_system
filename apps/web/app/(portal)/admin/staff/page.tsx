"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ROLE_LABELS, type Role } from "@campus/shared";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface StaffRow {
  id: string;
  loginId: string;
  name: string;
  role: Role;
  hasTotp: boolean;
  status: string;
}

export default function AdminStaffPage() {
  const qc = useQueryClient();
  const [cursor, setCursor] = React.useState<string | undefined>();
  const [loginId, setLoginId] = React.useState("");
  const [name, setName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState<Role>("staff");

  const usersQuery = useQuery({
    queryKey: ["admin", "staff", cursor],
    queryFn: () =>
      apiFetch<StaffRow[]>(
        `/users?limit=20${cursor ? `&cursor=${cursor}` : ""}`
      ),
  });

  const createStaff = useMutation({
    mutationFn: () =>
      apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({ loginId, name, password, role }),
      }),
    onSuccess: () => {
      toast.success("Account created.");
      setLoginId("");
      setName("");
      setPassword("");
      qc.invalidateQueries({ queryKey: ["admin", "staff"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Staff" subtitle="Accounts and roles" />

      <Card className="space-y-4">
        <CardHeader className="pb-0">
          <CardTitle>Add account</CardTitle>
        </CardHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createStaff.mutate();
          }}
          className="grid gap-3 md:grid-cols-5"
        >
          <Input
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder="Staff ID"
            required
          />
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name"
            required
          />
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Temp password (10+)"
            minLength={10}
            required
          />
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="staff">Staff</option>
            <option value="hod">HOD</option>
            <option value="security">Security</option>
          </Select>
          <Button type="submit" disabled={createStaff.isPending}>
            Add account
          </Button>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Accounts</CardTitle>
        </CardHeader>
        <DataTable
          data={usersQuery.data?.data ?? []}
          isLoading={usersQuery.isLoading}
          pagination={{
            hasPrev: Boolean(usersQuery.data?.pagination?.prevCursor),
            hasNext: Boolean(usersQuery.data?.pagination?.nextCursor),
            onPrev: () =>
              setCursor(usersQuery.data?.pagination?.prevCursor ?? undefined),
            onNext: () =>
              setCursor(usersQuery.data?.pagination?.nextCursor ?? undefined),
          }}
          columns={[
            { header: "Staff ID", accessorKey: "loginId" },
            { header: "Name", accessorKey: "name" },
            {
              header: "Role",
              cell: ({ row }) => ROLE_LABELS[row.original.role],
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
