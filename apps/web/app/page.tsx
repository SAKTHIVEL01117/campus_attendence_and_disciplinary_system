import Link from "next/link";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 h-14 bg-surface border-b border-border px-4 md:px-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-4 w-[3px] rounded-full bg-highlight" aria-hidden="true" />
          <span className="text-sm font-semibold text-text-primary">
            Campus Attendance &amp; Discipline
          </span>
        </div>
        <ThemeToggle />
      </header>

      <main className="max-w-[1120px] mx-auto p-4 md:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Phase 0 — Setup Complete (Local)"
          subtitle="Monorepo, Academic Navy design tokens, Cloudflare Worker skeletons, and barcode test harness."
        />

        <div className="grid gap-6 md:grid-cols-2">
          <Card className="space-y-3">
            <CardHeader className="pb-0">
              <CardTitle>Barcode Verification Harness</CardTitle>
              <StatusBadge domain="card" value="active" />
            </CardHeader>
            <p className="text-sm text-text-secondary">
              Verify physical student ID cards using the camera scanner or a USB
              keyboard-wedge scanner before Phase 1 begins.
            </p>
            <div>
              <Link
                href="/barcode-test"
                className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
              >
                Open barcode test
              </Link>
            </div>
          </Card>

          <Card className="space-y-3">
            <CardHeader className="pb-0">
              <CardTitle>Architecture &amp; Design System</CardTitle>
              <StatusBadge domain="issue" value="acknowledged" />
            </CardHeader>
            <p className="text-sm text-text-secondary">
              Portals (/login, /student, /staff, /hod, /admin, /master,
              /management, /gate) will be implemented in Phases 1–4 backed by
              D1, R2, Durable Objects, and Workflows.
            </p>
          </Card>
        </div>
      </main>
    </div>
  );
}
