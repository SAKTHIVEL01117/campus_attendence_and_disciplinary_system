"use client";

import * as React from "react";

export interface EvidenceItem {
  id: string;
  sha256: string;
  uploadedAt: string;
}

export function EvidenceGallery({ items }: { items: EvidenceItem[] }) {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  if (items.length === 0) {
    return (
      <p className="text-xs text-text-muted">No evidence photos attached.</p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-3">
        {items.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelectedId(item.id)}
            className="h-24 w-32 rounded-lg border border-border bg-surface-secondary text-xs font-medium text-text-secondary hover:bg-surface flex items-center justify-center focus-visible:ring-2 focus-visible:ring-highlight"
          >
            Evidence {idx + 1}
          </button>
        ))}
      </div>
      <p className="text-xs text-text-muted">Each view is logged.</p>

      {selectedId ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-highlight-foreground/60 p-4"
          onClick={() => setSelectedId(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="max-w-2xl w-full rounded-xl border border-border bg-surface p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/v1/evidence/${selectedId}`}
              alt="Issue evidence"
              className="w-full max-h-[70vh] object-contain rounded-lg"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="rounded-md border border-border-strong px-3 py-1.5 text-sm text-text-primary hover:bg-surface-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
