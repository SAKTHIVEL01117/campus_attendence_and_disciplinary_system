"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ROLE_HOME_ROUTE, type Role } from "@campus/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch, ApiClientError } from "@/lib/api-client";

type LoginResult =
  | { requiresTotp: true; challengeToken: string }
  | {
      requiresTotp: false;
      mustChangePassword: boolean;
      totpSetupRequired: boolean;
      user: { id: string; loginId: string; name: string; role: Role };
    };

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback: (token: string) => void;
          "expired-callback"?: () => void;
        }
      ) => string;
      reset: (id: string) => void;
      remove: (id: string) => void;
    };
  }
}

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = React.useState<
    "credentials" | "totp" | "totpSetup" | "password"
  >("credentials");
  const [loginId, setLoginId] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [challengeToken, setChallengeToken] = React.useState("");
  const [totpCode, setTotpCode] = React.useState("");
  const [setupSecret, setSetupSecret] = React.useState("");
  const [setupToken, setSetupToken] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [targetRole, setTargetRole] = React.useState<Role>("student");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [turnstileToken, setTurnstileToken] = React.useState("");
  const turnstileRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!TURNSTILE_SITE_KEY || step !== "credentials") return;
    let widgetId: string | null = null;
    const renderWidget = () => {
      if (!turnstileRef.current || !window.turnstile) return;
      widgetId = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: (token) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = renderWidget;
      document.head.appendChild(script);
    }

    return () => {
      if (widgetId && window.turnstile) {
        window.turnstile.remove(widgetId);
      }
    };
  }, [step]);

  const beginTotpSetup = async () => {
    const setup = await apiFetch<{
      secret: string;
      uri: string;
      setupToken: string;
    }>("/auth/totp/setup", { method: "POST" });
    setSetupSecret(setup.data.secret);
    setSetupToken(setup.data.setupToken);
    setTotpCode("");
    setStep("totpSetup");
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { data } = await apiFetch<LoginResult>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          loginId,
          password,
          platform: "web",
          turnstileToken: turnstileToken || undefined,
        }),
      });

      if (data.requiresTotp) {
        setChallengeToken(data.challengeToken);
        setStep("totp");
        return;
      }

      setTargetRole(data.user.role);
      if (data.mustChangePassword) {
        setStep("password");
        return;
      }
      if (data.totpSetupRequired) {
        await beginTotpSetup();
        return;
      }
      router.replace(ROLE_HOME_ROUTE[data.user.role] ?? "/");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to sign in."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { data } = await apiFetch<{
        mustChangePassword: boolean;
        user: { role: Role };
      }>("/auth/totp", {
        method: "POST",
        body: JSON.stringify({ challengeToken, code: totpCode }),
      });
      setTargetRole(data.user.role);
      if (data.mustChangePassword) {
        setStep("password");
        return;
      }
      router.replace(ROLE_HOME_ROUTE[data.user.role] ?? "/");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Invalid 6-digit code."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmTotpSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch("/auth/totp/confirm", {
        method: "POST",
        body: JSON.stringify({ setupToken, code: totpCode }),
      });
      toast.success("Two-factor authentication enabled.");
      router.replace(ROLE_HOME_ROUTE[targetRole] ?? "/");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Invalid 6-digit code."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: password,
          newPassword,
        }),
      });
      toast.success("Password updated.");
      router.replace(ROLE_HOME_ROUTE[targetRole] ?? "/");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update password."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-5 bg-surface">
      <section className="lg:col-span-3 bg-primary text-primary-foreground p-8 md:p-12 flex flex-col justify-between">
        <div className="flex items-center gap-2">
          <span className="h-4 w-[3px] rounded-full bg-highlight" aria-hidden="true" />
          <span className="text-sm font-semibold">
            Campus Attendance &amp; Discipline
          </span>
        </div>

        <div className="my-12 space-y-8 max-w-xl">
          <h1 className="text-3xl md:text-4xl font-semibold leading-tight">
            Scan, record and resolve.
            <br />
            One record for both campuses.
          </h1>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-primary-foreground/20 p-4">
              <p className="text-sm font-semibold">Barcode attendance</p>
              <p className="mt-1 text-xs text-primary-foreground/80">
                Works offline, syncs later
              </p>
            </div>
            <div className="rounded-xl border border-primary-foreground/20 p-4">
              <p className="text-sm font-semibold">Issues to HOD</p>
              <p className="mt-1 text-xs text-primary-foreground/80">
                Evidence, reply, appeal
              </p>
            </div>
            <div className="rounded-xl border border-primary-foreground/20 p-4">
              <p className="text-sm font-semibold">Card holds</p>
              <p className="mt-1 text-xs text-primary-foreground/80">
                Rotating temporary pass
              </p>
            </div>
            <div className="rounded-xl border border-primary-foreground/20 p-4">
              <p className="text-sm font-semibold">Full audit log</p>
              <p className="mt-1 text-xs text-primary-foreground/80">
                Every override on record
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-primary-foreground/75">
          CSE · IT · AIDS · ECE · MECH · AERO — Campus A and Campus B
        </p>
      </section>

      <section className="lg:col-span-2 flex items-center justify-center p-6 md:p-12 bg-surface">
        <div className="w-full max-w-[400px] space-y-6">
          <div>
            <h2 className="text-2xl font-semibold text-text-primary">
              {step === "credentials"
                ? "Sign in"
                : step === "totp"
                  ? "Two-factor verification"
                  : step === "totpSetup"
                    ? "Set up two-factor auth"
                    : "Change your password"}
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              {step === "credentials"
                ? "Register number or staff ID. No public sign-up."
                : step === "totp"
                  ? "Enter the 6-digit code from your authenticator app."
                  : step === "totpSetup"
                    ? "Add this secret to your authenticator app and enter the 6-digit code."
                    : "Set a new password (minimum 10 characters) before continuing."}
            </p>
          </div>

          {error ? (
            <div className="rounded-lg bg-danger-bg text-danger px-3 py-2 text-sm">
              {error}
            </div>
          ) : null}

          {step === "credentials" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-id"
                  className="text-sm font-medium text-text-secondary"
                >
                  Login ID
                </label>
                <Input
                  id="login-id"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="e.g. 912822104017"
                  required
                  autoComplete="username"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="text-sm font-medium text-text-secondary"
                >
                  Password
                </label>
                <Input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  required
                  autoComplete="current-password"
                />
              </div>
              {TURNSTILE_SITE_KEY ? (
                <div ref={turnstileRef} className="min-h-[65px]" />
              ) : (
                <div className="rounded-md border border-border bg-surface-secondary px-3 py-2 flex items-center justify-between text-xs text-text-secondary">
                  <span>✓ Verified · Human check (local dev)</span>
                  <span className="text-text-muted">Turnstile</span>
                </div>
              )}
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={loading}
              >
                {loading ? "Signing in..." : "Sign in"}
              </Button>
              <p className="text-xs text-text-muted">
                Admins and HODs enter a 6-digit code next. Forgot password? Ask
                your campus admin.
              </p>
            </form>
          ) : null}

          {step === "totp" ? (
            <form onSubmit={handleTotp} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="totp-code"
                  className="text-sm font-medium text-text-secondary"
                >
                  6-digit code
                </label>
                <Input
                  id="totp-code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="000000"
                  inputMode="numeric"
                  maxLength={6}
                  required
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={loading}
              >
                {loading ? "Verifying..." : "Verify"}
              </Button>
            </form>
          ) : null}

          {step === "totpSetup" ? (
            <form onSubmit={handleConfirmTotpSetup} className="space-y-4">
              <div className="rounded-md border border-border bg-surface-secondary p-3 space-y-1">
                <p className="text-xs font-medium text-text-secondary">
                  Authenticator secret
                </p>
                <p className="font-mono text-sm text-text-primary break-all">
                  {setupSecret}
                </p>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="totp-setup-code"
                  className="text-sm font-medium text-text-secondary"
                >
                  6-digit confirmation code
                </label>
                <Input
                  id="totp-setup-code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="000000"
                  inputMode="numeric"
                  maxLength={6}
                  required
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={loading}
              >
                {loading ? "Confirming..." : "Enable two-factor auth"}
              </Button>
            </form>
          ) : null}

          {step === "password" ? (
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="new-password"
                  className="text-sm font-medium text-text-secondary"
                >
                  New password
                </label>
                <Input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 10 characters"
                  minLength={10}
                  required
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={loading}
              >
                {loading ? "Saving..." : "Save password"}
              </Button>
            </form>
          ) : null}
        </div>
      </section>
    </div>
  );
}
