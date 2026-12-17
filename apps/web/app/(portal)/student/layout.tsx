"use client";

import { AppShell } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequireRole } from "@/lib/use-session";
import { formatKolkataDateTime } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/student" },
  { label: "Attendance", href: "/student/attendance" },
  { label: "Issues", href: "/student/issues" },
  { label: "ID card", href: "/student/card" },
  { label: "Profile", href: "/student/profile" },
];

export default function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: user, isLoading } = useRequireRole(["student"]);

  if (isLoading || !user) {
    return (
      <div className="min-h-screen bg-background p-8 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <AppShell
      portalTitle="Student"
      navItems={NAV_ITEMS}
      breadcrumb="Student"
      scopeLabel="Own records"
      timestamp={formatKolkataDateTime(new Date().toISOString())}
      userInitials={user.name.slice(0, 2).toUpperCase()}
    >
      {children}
    </AppShell>
  );
}
