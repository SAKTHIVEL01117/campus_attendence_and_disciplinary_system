"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useRequireRole } from "@/lib/use-session";

export default function StudentProfilePage() {
  const { data: user } = useRequireRole(["student"]);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");

  const changeMutation = useMutation({
    mutationFn: () =>
      apiFetch("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    onSuccess: () => {
      toast.success("Password updated.");
      setCurrentPassword("");
      setNewPassword("");
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Profile" />

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="space-y-3">
          <CardHeader className="pb-0">
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <div className="text-sm space-y-2">
            <div className="flex justify-between">
              <span className="text-text-muted">Name</span>
              <span className="text-text-primary">{user?.name ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Register no.</span>
              <span className="text-text-primary tabular-nums">
                {user?.loginId ?? "—"}
              </span>
            </div>
          </div>
        </Card>

        <Card className="space-y-4">
          <CardHeader className="pb-0">
            <CardTitle>Password</CardTitle>
          </CardHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              changeMutation.mutate();
            }}
            className="space-y-3"
          >
            <Input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              required
            />
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (10+)"
              minLength={10}
              required
            />
            <Button type="submit" disabled={changeMutation.isPending}>
              Change password
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
