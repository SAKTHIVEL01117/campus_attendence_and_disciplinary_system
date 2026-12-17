"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatCard } from "@/components/dashboard/StatCard";
import { RecentActivityCard } from "@/components/dashboard/RecentActivityCard";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { formatKolkataDateTime } from "@/lib/utils";

interface IssueSummary {
  id: string;
  departmentCode: string;
  status: string;
  escalationLevel: number;
  createdAt: string;
}

interface HeldCardSummary {
  custodyId: string;
  dueAt: string;
}

export default function AdminDashboardPage() {
  const students = useQuery({
    queryKey: ["students", "summary"],
    queryFn: () => apiFetch<unknown[]>("/students?limit=100").then((r) => r.data),
  });
  const cards = useQuery({
    queryKey: ["cards", "summary"],
    queryFn: () => apiFetch<unknown[]>("/cards?limit=100").then((r) => r.data),
  });
  const issues = useQuery({
    queryKey: ["issues", "admin-summary"],
    queryFn: () => apiFetch<IssueSummary[]>("/issues?limit=20").then((r) => r.data),
  });
  const heldCards = useQuery({
    queryKey: ["cards", "held-summary"],
    queryFn: () =>
      apiFetch<HeldCardSummary[]>("/cards/held?limit=50").then((r) => r.data),
  });

  const isLoading =
    students.isLoading || cards.isLoading || issues.isLoading || heldCards.isLoading;
  const firstError =
    students.error || cards.error || issues.error || heldCards.error;

  const [nowMs] = React.useState(() => Date.now());
  const openIssues = (issues.data ?? []).filter(
    (i) => i.status !== "closed" && i.status !== "dismissed"
  );
  const escalatedCount = openIssues.filter((i) => i.escalationLevel > 0).length;
  const overdueHolds = (heldCards.data ?? []).filter(
    (h) => new Date(h.dueAt).getTime() < nowMs
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" subtitle="Campus overview" />

      {firstError ? (
        <ErrorState
          message={
            firstError instanceof ApiClientError
              ? firstError.message
              : "Failed to load campus overview."
          }
          requestId={
            firstError instanceof ApiClientError ? firstError.requestId : undefined
          }
          onRetry={() => {
            students.refetch();
            cards.refetch();
            issues.refetch();
            heldCards.refetch();
          }}
        />
      ) : null}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Students"
            value={students.data?.length ?? 0}
            hint="Active in page"
          />
          <StatCard
            label="Linked cards"
            value={cards.data?.length ?? 0}
            hint="Active in page"
          />
          <StatCard
            label="Open issues"
            value={openIssues.length}
            hint={`${escalatedCount} escalated`}
          />
          <StatCard
            label="Held cards"
            value={heldCards.data?.length ?? 0}
            hint={`${overdueHolds} overdue`}
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-0 overflow-hidden">
          <CardHeader className="px-6 py-4 border-b border-border flex flex-row items-center justify-between">
            <CardTitle>Issue desk</CardTitle>
            <Link
              href="/admin/issues"
              className="text-xs font-medium text-primary hover:underline"
            >
              Open desk
            </Link>
          </CardHeader>
          {openIssues.length === 0 ? (
            <p className="px-6 py-6 text-sm text-text-muted">
              No open issues in your campus.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
                  <tr>
                    <th className="px-4 py-3 font-medium">Issue</th>
                    <th className="px-4 py-3 font-medium">Dept</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {openIssues.slice(0, 5).map((item) => (
                    <tr key={item.id} className="hover:bg-surface-secondary">
                      <td className="px-4 py-3 font-mono text-xs text-text-primary">
                        {item.id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3 text-text-secondary">
                        {item.departmentCode}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge domain="issue" value={item.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <RecentActivityCard
          items={(issues.data ?? []).slice(0, 5).map((item) => ({
            id: item.id,
            timeLabel: formatKolkataDateTime(item.createdAt),
            description: `Issue ${item.id.slice(0, 8)} · ${item.departmentCode}`,
            domain: "issue" as const,
            statusValue: item.status,
          }))}
        />
      </div>
    </div>
  );
}
