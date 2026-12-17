"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { ScopeLabel } from "@/components/layout/ScopeLabel";
import { GateResult } from "@/components/cards/GateResult";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useRequireRole } from "@/lib/use-session";
import { formatKolkataDateTime } from "@/lib/utils";

interface GateCheckResult {
  valid: boolean;
  studentId?: string;
  name?: string;
  photoKey?: string | null;
  reason?: string;
  validUntil?: string;
}

interface RecentScan {
  id: string;
  name: string;
  valid: boolean;
  label: string;
}

export default function GatePage() {
  const { data: user } = useRequireRole([
    "security",
    "staff",
    "hod",
    "campus_admin",
    "super_admin",
  ]);
  const [scanInput, setScanInput] = React.useState("");
  const [result, setResult] = React.useState<GateCheckResult | null>(null);
  const [recentScans, setRecentScans] = React.useState<RecentScan[]>([]);
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);

  const verifyMutation = useMutation({
    mutationFn: async (raw: string): Promise<GateCheckResult> => {
      const value = raw.trim();
      if (value.includes(".")) {
        const res = await apiFetch<GateCheckResult>("/passes/verify", {
          method: "POST",
          body: JSON.stringify({ token: value }),
        });
        return res.data;
      }
      const res = await apiFetch<{
        studentId: string;
        name: string;
        photoKey?: string | null;
        cardStatus: string;
        valid: boolean;
      }>(`/students/lookup?barcode=${encodeURIComponent(value)}`);
      return {
        valid: res.data.valid,
        studentId: res.data.studentId,
        name: res.data.name,
        photoKey: res.data.photoKey,
        reason: res.data.valid ? undefined : res.data.cardStatus,
      };
    },
    onSuccess: (data) => {
      setResult(data);
      setScanInput("");
      setRecentScans((prev) => [
        {
          id: `${Date.now()}`,
          name: data.name ?? "Unknown",
          valid: data.valid,
          label: data.valid ? "Valid" : (data.reason ?? "Blocked"),
        },
        ...prev.slice(0, 4),
      ]);
    },
    onError: (e) => {
      const msg = e instanceof ApiClientError ? e.message : "Blocked";
      setResult({ valid: false, reason: msg });
    },
  });

  React.useEffect(() => {
    if (!cameraOpen || !videoRef.current) return;
    let active = true;
    const reader = new BrowserMultiFormatReader();
    let controls: { stop: () => void } | undefined;

    reader
      .decodeFromVideoDevice(undefined, videoRef.current, (res) => {
        if (!active || !res) return;
        setCameraOpen(false);
        verifyMutation.mutate(res.getText());
      })
      .then((ctrl) => {
        if (!active) ctrl.stop();
        else controls = ctrl;
      })
      .catch(() => {
        if (active) setCameraOpen(false);
      });

    return () => {
      active = false;
      controls?.stop();
    };
  }, [cameraOpen, verifyMutation]);

  if (!user) return null;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 h-14 bg-surface border-b border-border px-4 md:px-6 flex items-center justify-between">
        <span className="text-sm font-semibold text-text-primary">Gate</span>
        <div className="flex items-center gap-3">
          <ScopeLabel label="Campus gate" />
          <span className="text-xs text-text-muted tabular-nums">
            {formatKolkataDateTime(new Date().toISOString())}
          </span>
          <ThemeToggle />
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto p-4 md:p-6 lg:p-8 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {result ? (
            <GateResult
              valid={result.valid}
              name={result.name}
              photoUrl={
                result.studentId && result.photoKey
                  ? `/api/v1/students/${result.studentId}/photo`
                  : null
              }
              reason={result.reason}
              validUntil={result.validUntil}
            />
          ) : (
            <Card className="min-h-[360px] flex items-center justify-center text-sm text-text-muted">
              Scan a student ID card or temporary pass to verify entry.
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="space-y-4 h-fit">
            <CardHeader className="pb-0">
              <CardTitle>Scan card or pass</CardTitle>
            </CardHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (scanInput.trim()) verifyMutation.mutate(scanInput);
              }}
              className="space-y-3"
            >
              <Input
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Focus here for a USB scanner"
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  type="submit"
                  variant="secondary"
                  className="flex-1"
                  disabled={verifyMutation.isPending}
                >
                  Verify
                </Button>
                <Button
                  type="button"
                  className="flex-1"
                  onClick={() => setCameraOpen((v) => !v)}
                >
                  {cameraOpen ? "Close camera" : "Open camera"}
                </Button>
              </div>
            </form>
            {cameraOpen ? (
              <video
                ref={videoRef}
                className="w-full rounded-lg border border-border bg-surface-secondary"
                muted
                playsInline
              />
            ) : null}
          </Card>

          <Card className="p-0 overflow-hidden">
            <CardHeader className="px-6 py-4 border-b border-border">
              <CardTitle>Recent scans</CardTitle>
            </CardHeader>
            {recentScans.length === 0 ? (
              <p className="px-6 py-4 text-sm text-text-muted">
                No scans yet in this session.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {recentScans.map((s) => (
                  <li
                    key={s.id}
                    className="px-6 py-3 flex items-center justify-between text-sm"
                  >
                    <span className="text-text-primary truncate">{s.name}</span>
                    <StatusBadge
                      domain="card"
                      value={s.valid ? "active" : "blocked"}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
