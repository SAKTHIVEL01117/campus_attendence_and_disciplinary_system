"use client";

import * as React from "react";
import { Header } from "@/components/layout/Header";
import { Sidebar, type NavItem } from "@/components/layout/Sidebar";

export function AppShell({
  portalTitle,
  navItems,
  breadcrumb,
  scopeLabel,
  timestamp,
  userInitials,
  children,
}: {
  portalTitle: string;
  navItems: NavItem[];
  breadcrumb: string;
  scopeLabel: string;
  timestamp: string;
  userInitials: string;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = React.useState(false);

  return (
    <div className="min-h-screen bg-background flex">
      <Sidebar
        portalTitle={portalTitle}
        items={navItems}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          breadcrumb={breadcrumb}
          scopeLabel={scopeLabel}
          timestamp={timestamp}
          userInitials={userInitials}
          onOpenMenu={() => setMenuOpen(true)}
        />
        <main className="flex-1 w-full max-w-[1440px] mx-auto p-4 md:p-6 lg:p-8 space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
