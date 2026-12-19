"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { OfflineBanner } from "@/components/attendance/OfflineBanner";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface RosterResponse {
  session: { id: string; status: string; date: string };
  roster: Array<{
    studentId: string;
    registerNo: string;
    name: string;
    photoKey: string | null;
    barcodeValue: string | null;
  }>;
  marked: Array<{ studentId: string; status: string; method: string }>;
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export default function StaffScanSessionPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const isOnline = React.useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );
  const [barcode, setBarcode] = React.useState("");
  const [manualReason, setManualReason] = React.useState("");
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [lastScanned, setLastScanned] = React.useState<{
    studentId: string;
    name: string;
    registerNo: string;
    photoKey: string | null;
    status: string;
  } | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const scanMutateRef = React.useRef<(p: { code?: string; studentId?: string; method: "barcode" | "temp_pass" | "manual"; note?: string }) => void>(() => {});

  const rosterQuery = useQuery({
    queryKey: ["session-roster", id],
    queryFn: () => apiFetch<RosterResponse>(`/sessions/${id}/roster`).then((r) => r.data),
  });

  const scanMutation = useMutation({
    mutationFn: (payload: {
      code?: string;
      studentId?: string;
      method: "barcode" | "temp_pass" | "manual";
      note?: string;
    }) =>
      apiFetch<{
        results: Array<{ outcome: string; status?: string; studentId?: string; message?: string }>;
      }>(`/sessions/${id}/scans`, {
        method: "POST",
        body: JSON.stringify({
          scans: [
            {
              clientScanId: crypto.randomUUID(),
              barcode: payload.method === "barcode" ? payload.code : undefined,
              passToken: payload.method === "temp_pass" ? payload.code : undefined,
              studentId: payload.studentId,
              method: payload.method,
              note: payload.note,
              scannedAt: new Date().toISOString(),
            },
          ],
        }),
      }),
    onSuccess: (res) => {
      const outcome = res.data.results[0];
      if (outcome?.outcome === "accepted") {
        toast.success("Marked");
        const stu = rosterQuery.data?.roster.find(
          (r) => r.studentId === outcome.studentId
        );
        if (stu) {
          setLastScanned({
            studentId: stu.studentId,
            name: stu.name,
            registerNo: stu.registerNo,
            photoKey: stu.photoKey,
            status: outcome.status ?? "present",
          });
        }
      } else {
        toast.error(outcome?.message ?? outcome?.outcome ?? "Rejected");
      }
      setBarcode("");
      setManualReason("");
      qc.invalidateQueries({ queryKey: ["session-roster", id] });
    },
    onError: (e) => {
      toast.error(e instanceof ApiClientError ? e.message : "Scan failed.");
    },
  });

  React.useEffect(() => {
    scanMutateRef.current = scanMutation.mutate;
  }, [scanMutation.mutate]);

  React.useEffect(() => {
    if (!cameraOpen || !videoRef.current) return;
    let active = true;
    const reader = new BrowserMultiFormatReader();
    let controls: { stop: () => void } | undefined;

    reader
      .decodeFromVideoDevice(undefined, videoRef.current, (res) => {
        if (!active || !res) return;
        const text = res.getText();
        scanMutateRef.current({
          code: text,
          method: text.includes(".") ? "temp_pass" : "barcode",
        });
      })
      .then((ctrl) => {
        if (!active) ctrl.stop();
        else controls = ctrl;
      })
      .catch(() => {
        if (active) {
          setCameraOpen(false);
          toast.error("Camera unavailable. Use manual or USB input.");
        }
      });

    return () => {
      active = false;
      controls?.stop();
    };
  }, [cameraOpen]);

  const submitMutation = useMutation({
    mutationFn: (headcount: number) =>
      apiFetch(`/sessions/${id}/submit`, {
        method: "POST",
        body: JSON.stringify({ headcount }),
      }),
    onSuccess: () => {
      toast.success("Attendance submitted.");
      setConfirmOpen(false);
      qc.invalidateQueries({ queryKey: ["session-roster", id] });
    },
    onError: (e) => {
      toast.error(e instanceof ApiClientError ? e.message : "Submit failed.");
    },
  });

  if (rosterQuery.isLoading) return <Skeleton className="h-64 w-full" />;
  if (rosterQuery.isError || !rosterQuery.data) {
    return (
      <ErrorState
        message="Unable to load session roster."
        onRetry={() => rosterQuery.refetch()}
      />
    );
  }

  const { session, roster, marked } = rosterQuery.data;
  const markedMap = new Map(marked.map((m) => [m.studentId, m.status]));
  const unscannedCount = roster.length - markedMap.size;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scan attendance"
        subtitle={`Scanned ${markedMap.size} / Roster ${roster.length}`}
        actions={
          session.status === "open" ? (
            <Button onClick={() => setConfirmOpen(true)}>Submit attendance</Button>
          ) : (
            <StatusBadge domain="attendance" value="present" />
          )
        }
      />

      {!isOnline ? <OfflineBanner unsyncedCount={0} /> : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          {session.status === "open" ? (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <CardTitle>Scanner</CardTitle>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setCameraOpen((v) => !v)}
                >
                  {cameraOpen ? "Close camera" : "Open camera"}
                </Button>
              </div>
              {cameraOpen ? (
                <video
                  ref={videoRef}
                  className="w-full max-h-64 rounded-lg border border-border bg-surface-secondary"
                  muted
                  playsInline
                />
              ) : null}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = barcode.trim();
                  if (!v) return;
                  scanMutation.mutate({
                    code: v,
                    method: v.includes(".") ? "temp_pass" : "barcode",
                  });
                }}
                className="flex gap-3"
              >
                <Input
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Scan barcode, pass, or enter register number"
                  autoFocus
                />
                <Button type="submit" disabled={scanMutation.isPending}>
                  Record
                </Button>
              </form>
            </Card>
          ) : null}

          <Card className="p-0 overflow-hidden">
            <CardHeader className="px-6 py-4 border-b border-border">
              <CardTitle>Section roster</CardTitle>
            </CardHeader>
            <ul className="divide-y divide-border">
              {roster.map((stu) => {
                const st = markedMap.get(stu.studentId) ?? "not_marked";
                return (
                  <li
                    key={stu.studentId}
                    className="px-6 py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-text-primary">{stu.name}</p>
                      <p className="text-xs text-text-muted tabular-nums">
                        {stu.registerNo}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge domain="attendance" value={st} />
                      {session.status === "open" && st === "not_marked" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            const reason =
                              manualReason.trim() || "Marked manually by staff";
                            scanMutation.mutate({
                              studentId: stu.studentId,
                              method: "manual",
                              note: reason,
                            });
                          }}
                        >
                          Mark manually
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="space-y-3">
            <CardTitle>Last scanned student</CardTitle>
            {lastScanned ? (
              <div className="space-y-3">
                <div className="h-32 w-28 rounded-lg border border-border bg-surface-secondary flex items-center justify-center overflow-hidden text-xs text-text-muted">
                  {lastScanned.photoKey ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/v1/students/${lastScanned.studentId}/photo`}
                      alt={lastScanned.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    "Photo"
                  )}
                </div>
                <div>
                  <p className="font-semibold text-text-primary">
                    {lastScanned.name}
                  </p>
                  <p className="text-xs text-text-muted tabular-nums">
                    {lastScanned.registerNo}
                  </p>
                </div>
                <StatusBadge domain="attendance" value={lastScanned.status} />
              </div>
            ) : (
              <p className="text-xs text-text-muted">
                Scan a card to verify the student photo.
              </p>
            )}
          </Card>
          {session.status === "open" ? (
            <Card className="space-y-2">
              <label
                htmlFor="manual-note"
                className="text-xs font-medium text-text-secondary"
              >
                Manual mark reason
              </label>
              <Input
                id="manual-note"
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                placeholder="e.g. Forgot ID card"
              />
            </Card>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Submit attendance"
        description={`${markedMap.size} students scanned. ${unscannedCount} unscanned students will be marked absent.`}
        confirmLabel="Submit"
        isPending={submitMutation.isPending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => submitMutation.mutate(markedMap.size)}
      />
    </div>
  );
}
