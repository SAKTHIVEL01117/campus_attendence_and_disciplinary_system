import * as React from "react";
import { cn } from "@/lib/utils";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "w-full bg-surface border border-border-strong rounded-md px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight focus-visible:border-highlight disabled:cursor-not-allowed disabled:opacity-50 min-h-[88px]",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";
