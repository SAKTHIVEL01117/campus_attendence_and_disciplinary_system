"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { apiFetch, ApiClientError } from "@/lib/api-client";

export default function StudentIdCardPage() {
  const [passToken, setPassToken] = React.useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = React.useState(0);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const requestPass = useMutation({
    mutationFn: () =>
      apiFetch<{ token: string; ttlSeconds: number }>("/passes", {
        method: "POST",
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setPassToken(res.data.token);
      setSecondsLeft(res.data.ttlSeconds);
    },
    onError: (e) => {
      setPassToken(null);
      setErrorMsg(
        e instanceof ApiClientError ? e.message : "No active temporary pass."
      );
    },
  });

  React.useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [secondsLeft]);

  return (
    <div className="space-y-6">
      <PageHeader title="ID card" />

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="space-y-3">
          <CardHeader className="pb-0">
            <CardTitle>Temporary pass</CardTitle>
            <StatusBadge
              domain="card"
              value={passToken && secondsLeft > 0 ? "held" : "active"}
            />
          </CardHeader>
          <p className="text-sm text-text-secondary">
            When your ID card is held by your HOD, generate a 60-second
            rotating temporary pass to show at the gate or to staff.
          </p>
          <Button
            onClick={() => requestPass.mutate()}
            disabled={requestPass.isPending}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {passToken ? "Refresh pass" : "Generate pass"}
          </Button>
          {errorMsg ? (
            <p className="text-xs text-text-muted">{errorMsg}</p>
          ) : null}
        </Card>

        {passToken ? (
          <Card className="space-y-3">
            <CardHeader className="pb-0">
              <CardTitle>Live pass token</CardTitle>
              <span className="text-xs font-medium text-info tabular-nums">
                Refreshes in {secondsLeft}s
              </span>
            </CardHeader>
            <div className="rounded-lg border border-border bg-surface-secondary p-4 break-all font-mono text-xs text-text-primary">
              {passToken}
            </div>
            <p className="text-xs text-text-muted">
              Show at the gate or to staff. Screenshots expire.
            </p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
