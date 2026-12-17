"use client";

import { AppShell } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequireRole } from "@/lib/use-session";
import { formatKolkataDateTime } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Today", href: "/staff" },
  { label: "History", href: "/staff/attendance" },
  { label: "Raise issue", href: "/staff/issues/new" },
  { label: "My issues", href: "/staff/issues" },
];

export default function StaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: user, isLoading } = useRequireRole(["staff", "hod", "super_admin"]);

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
      portalTitle="Staff"
      navItems={NAV_ITEMS}
      breadcrumb="Staff"
      scopeLabel={user.campusId ? "Campus" : "All"}
      timestamp={formatKolkataDateTime(new Date().toISOString())}
      userInitials={user.name.slice(0, 2).toUpperCase()}
    >
      {children}
    </AppShell>
  );
}
