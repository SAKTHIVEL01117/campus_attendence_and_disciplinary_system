import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function ForbiddenPage() {
  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-surface border border-border rounded-xl p-6 text-center space-y-4 shadow-card">
        <div className="mx-auto w-10 h-10 rounded-full bg-danger-bg text-danger flex items-center justify-center">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold text-text-primary">Access denied</h1>
        <p className="text-sm text-text-secondary">
          You do not have permission to open this page.
        </p>
        <Link
          href="/login"
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
        >
          Return to sign in
        </Link>
      </div>
    </main>
  );
}
