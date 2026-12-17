"use client";

import { Bell, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScopeLabel } from "@/components/layout/ScopeLabel";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export function Header({
  breadcrumb,
  scopeLabel,
  timestamp,
  userInitials,
  onOpenMenu,
}: {
  breadcrumb: string;
  scopeLabel: string;
  timestamp: string;
  userInitials: string;
  onOpenMenu: () => void;
}) {
  return (
    <header className="sticky top-0 z-40 h-14 bg-surface border-b border-border px-4 md:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={onOpenMenu}
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </Button>
        <span className="truncate text-xs text-text-muted">{breadcrumb}</span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <ScopeLabel label={scopeLabel} />
        <span className="hidden md:inline text-xs text-text-muted tabular-nums">
          {timestamp}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Notifications"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
        </Button>
        <ThemeToggle />
        <div
          className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-subtle text-xs font-semibold text-primary"
          aria-label="User menu"
        >
          {userInitials}
        </div>
      </div>
    </header>
  );
}
