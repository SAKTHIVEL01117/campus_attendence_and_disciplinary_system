"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface NavItem {
  label: string;
  href: string;
}

export function Sidebar({
  portalTitle,
  items,
  open,
  onClose,
}: {
  portalTitle: string;
  items: NavItem[];
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();

  const navContent = (
    <div className="flex h-full flex-col bg-surface border-r border-border w-64">
      <div className="flex h-14 items-center justify-between px-4 border-b border-border">
        <div className="flex items-center gap-2">
          <span className="h-4 w-[3px] rounded-full bg-highlight" aria-hidden="true" />
          <span className="text-sm font-semibold text-text-primary">
            {portalTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden rounded-md p-1.5 text-text-secondary hover:bg-surface-secondary"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <nav className="flex-1 space-y-1 p-3" aria-label={portalTitle}>
        {items.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className={cn(
                "flex items-center rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary-subtle text-primary border-l-[3px] border-highlight"
                  : "text-text-secondary hover:bg-surface-secondary"
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>
      {open ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-highlight-foreground/40"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{navContent}</aside>
        </div>
      ) : null}
    </>
  );
}
