"use client";

import { AppShell } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequireRole } from "@/lib/use-session";
import { formatKolkataDateTime } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/admin" },
  { label: "Students", href: "/admin/students" },
  { label: "Staff", href: "/admin/staff" },
  { label: "Cards", href: "/admin/cards" },
  { label: "Timetable", href: "/admin/timetable" },
  { label: "Issue desk", href: "/admin/issues" },
  { label: "Reports", href: "/admin/reports" },
];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: user, isLoading } = useRequireRole([
    "campus_admin",
    "super_admin",
  ]);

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
      portalTitle="Campus admin"
      navItems={NAV_ITEMS}
      breadcrumb="Admin"
      scopeLabel={user.campusId ? "Campus" : "All campuses"}
      timestamp={formatKolkataDateTime(new Date().toISOString())}
      userInitials={user.name.slice(0, 2).toUpperCase()}
    >
      {children}
    </AppShell>
  );
}
