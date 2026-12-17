"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ROLES, ROLE_LABELS, type Role } from "@campus/shared";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface UserRow {
  id: string;
  loginId: string;
  name: string;
  role: Role;
  status: string;
  hasTotp: boolean;
}

export default function MasterUsersPage() {
  const qc = useQueryClient();
  const [cursor, setCursor] = React.useState<string | undefined>();
  const [loginId, setLoginId] = React.useState("");
  const [name, setName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState<Role>("campus_admin");
  const [revokeTarget, setRevokeTarget] = React.useState<UserRow | null>(null);

  const usersQuery = useQuery({
    queryKey: ["users", cursor],
    queryFn: () =>
      apiFetch<UserRow[]>(`/users?limit=20${cursor ? `&cursor=${cursor}` : ""}`),
  });

  const createUser = useMutation({
    mutationFn: () =>
      apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({ loginId, name, password, role }),
      }),
    onSuccess: () => {
      toast.success("User created.");
      setLoginId("");
      setName("");
      setPassword("");
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  const revokeSessions = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/users/${id}/revoke-sessions`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Sessions revoked.");
      setRevokeTarget(null);
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Users" subtitle="Keep 2 to 3 super admins" />

      <Card className="space-y-4">
        <CardHeader className="pb-0">
          <CardTitle>Create account</CardTitle>
        </CardHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createUser.mutate();
          }}
          className="grid gap-3 md:grid-cols-5"
        >
          <Input
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder="Login ID (e.g. C0101)"
            required
          />
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full name"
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
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
          <Button type="submit" disabled={createUser.isPending}>
            Create user
          </Button>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Accounts and roles</CardTitle>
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
            { header: "ID", accessorKey: "loginId" },
            { header: "Name", accessorKey: "name" },
            {
              header: "Role",
              cell: ({ row }) => ROLE_LABELS[row.original.role],
            },
            {
              header: "TOTP",
              cell: ({ row }) => (
                <StatusBadge
                  domain="attendance"
                  value={row.original.hasTotp ? "present" : "late"}
                />
              ),
            },
            {
              header: "Action",
              cell: ({ row }) => (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setRevokeTarget(row.original)}
                >
                  Revoke sessions
                </Button>
              ),
            },
          ]}
        />
      </Card>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke all sessions?"
        description={`This will immediately sign out ${revokeTarget?.loginId ?? "this user"} from all web and mobile devices.`}
        confirmLabel="Revoke sessions"
        destructive
        isPending={revokeSessions.isPending}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => {
          if (revokeTarget) revokeSessions.mutate(revokeTarget.id);
        }}
      />
    </div>
  );
}
