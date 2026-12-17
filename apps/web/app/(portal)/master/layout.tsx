"use client";

import { AppShell } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequireRole } from "@/lib/use-session";
import { formatKolkataDateTime } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Overview", href: "/master" },
  { label: "Organisation", href: "/master/org" },
  { label: "Users", href: "/master/users" },
  { label: "Rules", href: "/master/rules" },
  { label: "Audit", href: "/master/audit" },
  { label: "Settings", href: "/master/settings" },
];

export default function MasterLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: user, isLoading } = useRequireRole(["super_admin"]);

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
      portalTitle="Super admin"
      navItems={NAV_ITEMS}
      breadcrumb="Master"
      scopeLabel="Both campuses"
      timestamp={formatKolkataDateTime(new Date().toISOString())}
      userInitials={user.name.slice(0, 2).toUpperCase()}
    >
      {children}
    </AppShell>
  );
}
