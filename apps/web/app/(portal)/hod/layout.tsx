"use client";

import { AppShell } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequireRole } from "@/lib/use-session";
import { formatKolkataDateTime } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/hod" },
  { label: "Held cards", href: "/hod/cards" },
  { label: "Attendance", href: "/hod/attendance" },
  { label: "Reports", href: "/hod/reports" },
];

export default function HodLayout({ children }: { children: React.ReactNode }) {
  const { data: user, isLoading } = useRequireRole(["hod", "super_admin"]);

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
      portalTitle="HOD"
      navItems={NAV_ITEMS}
      breadcrumb="HOD"
      scopeLabel={user.departmentId ? "Department" : "All"}
      timestamp={formatKolkataDateTime(new Date().toISOString())}
      userInitials={user.name.slice(0, 2).toUpperCase()}
    >
      {children}
    </AppShell>
  );
}
