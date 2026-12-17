"use client";

import * as React from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { Camera, CameraOff, Check, Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { PageHeader } from "@/components/layout/PageHeader";

interface ScanResult {
  id: string;
  value: string;
  source: "camera" | "usb";
  scannedAt: string;
}

export default function BarcodeTestPage() {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const controlsRef = React.useRef<IScannerControls | null>(null);
  const [cameraActive, setCameraActive] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [usbInput, setUsbInput] = React.useState("");
  const [results, setResults] = React.useState<ScanResult[]>([]);

  const recordScan = React.useCallback(
    (value: string, source: "camera" | "usb") => {
      const trimmed = value.trim();
      if (!trimmed) return;
      setResults((prev) => [
        {
          id: crypto.randomUUID(),
          value: trimmed,
          source,
          scannedAt: new Intl.DateTimeFormat("en-IN", {
            timeZone: "Asia/Kolkata",
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
            hour12: true,
          }).format(new Date()),
        },
        ...prev.slice(0, 19),
      ]);
    },
    []
  );

  const stopCamera = React.useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraActive(false);
  }, []);

  const startCamera = React.useCallback(async () => {
    setCameraError(null);
    if (!videoRef.current) return;
    try {
      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromVideoDevice(
        undefined,
        videoRef.current,
        (result) => {
          if (result) {
            recordScan(result.getText(), "camera");
          }
        }
      );
      controlsRef.current = controls;
      setCameraActive(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : "Unable to access camera. Check browser permissions."
      );
      setCameraActive(false);
    }
  }, [recordScan]);

  React.useEffect(() => stopCamera, [stopCamera]);

  const handleUsbSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    recordScan(usbInput, "usb");
    setUsbInput("");
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 h-14 bg-surface border-b border-border px-4 md:px-6 flex items-center justify-between">
        <span className="text-sm font-semibold text-text-primary">
          Phase 0 · Barcode Test Harness
        </span>
        <ThemeToggle />
      </header>

      <main className="max-w-[1120px] mx-auto p-4 md:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="ID Card Barcode Verification"
          subtitle="Test physical student ID cards with a device camera (@zxing/browser) or a USB keyboard-wedge scanner."
        />

        <div className="grid gap-6 md:grid-cols-2">
          <Card className="space-y-4">
            <CardHeader className="pb-0">
              <CardTitle>Camera scanner</CardTitle>
              {cameraActive ? (
                <Button variant="secondary" size="sm" onClick={stopCamera}>
                  <CameraOff className="h-4 w-4" aria-hidden="true" />
                  Stop camera
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={startCamera}>
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  Open camera
                </Button>
              )}
            </CardHeader>

            <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-highlight-foreground flex items-center justify-center border border-border">
              <video
                ref={videoRef}
                className="h-full w-full object-cover"
                muted
                playsInline
              />
              {!cameraActive ? (
                <p className="absolute px-4 text-center text-xs text-text-muted">
                  Click &ldquo;Open camera&rdquo; and point at the ID card barcode.
                </p>
              ) : null}
            </div>

            {cameraError ? (
              <p className="text-xs text-danger">{cameraError}</p>
            ) : null}
          </Card>

          <Card className="space-y-4">
            <CardHeader className="pb-0">
              <CardTitle>USB scanner / manual test</CardTitle>
              <Keyboard className="h-4 w-4 text-text-muted" aria-hidden="true" />
            </CardHeader>

            <form onSubmit={handleUsbSubmit} className="flex gap-2">
              <Input
                value={usbInput}
                onChange={(e) => setUsbInput(e.target.value)}
                placeholder="Focus here for a USB scanner"
                aria-label="USB barcode scanner input"
              />
              <Button type="submit" variant="primary">
                Record
              </Button>
            </form>

            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-medium uppercase text-text-secondary">
                Recent scans ({results.length})
              </h3>
              {results.length === 0 ? (
                <p className="text-xs text-text-muted py-6 text-center">
                  No scans recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {results.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between py-2 text-sm"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Check
                          className="h-4 w-4 text-success shrink-0"
                          aria-hidden="true"
                        />
                        <span className="font-medium text-text-primary truncate tabular-nums">
                          {item.value}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge
                          domain="attendance"
                          value={item.source === "camera" ? "present" : "on_duty"}
                        />
                        <span className="text-xs text-text-muted tabular-nums">
                          {item.scannedAt}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
