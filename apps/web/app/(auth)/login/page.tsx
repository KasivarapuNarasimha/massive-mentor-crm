"use client";

import { useState, useEffect } from "react";
import { useAuth, type LoginResult } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { PasswordInput } from "@/components/ui/PasswordInput";

type SessionConflict = NonNullable<
  Extract<LoginResult, { sessionLimit?: unknown }>["sessionLimit"]
>;

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sessionConflict, setSessionConflict] = useState<SessionConflict | null>(null);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [googlePromptOpen, setGooglePromptOpen] = useState(false);
  const [googleMockEmail, setGoogleMockEmail] = useState("");
  const [googleMockName, setGoogleMockName] = useState("");

  const { login, loginWithGoogle, isAuthenticated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isAuthenticated) {
      router.replace("/dashboard");
    }
  }, [isAuthenticated, router]);

  const finishLogin = async () => {
    const home =
      (typeof window !== "undefined" &&
        localStorage.getItem("massive_mentor_portal_home")) ||
      "/dashboard";
    try {
      const token = localStorage.getItem("massive_mentor_token");
      if (token) {
        const { api } = await import("@/lib/api");
        const portalRes = await api.getCurrentPortal(token);
        if (portalRes.success && portalRes.data?.homeRoute) {
          localStorage.setItem("massive_mentor_portal_home", portalRes.data.homeRoute);
          localStorage.setItem(
            "massive_mentor_dashboard_key",
            portalRes.data.defaultDashboardKey || "main"
          );
          router.push(portalRes.data.homeRoute);
          return;
        }
      }
    } catch {
      /* fall through */
    }
    router.push(home);
  };

  const handleGoogleAuth = async (googleEmail?: string, googleName?: string) => {
    setIsGoogleSubmitting(true);
    try {
      const targetEmail = googleEmail || email || "user@example.com";
      const targetName = googleName || "User";

      const res = await loginWithGoogle({
        email: targetEmail,
        name: targetName,
      });

      if (res.success) {
        toast.success("Signed in with Google!");
        if (res.isNewUser) {
          router.push("/onboarding");
        } else {
          await finishLogin();
        }
      } else {
        toast.error(res.error || "Google authentication failed");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Google authentication failed");
    } finally {
      setIsGoogleSubmitting(false);
      setGooglePromptOpen(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSessionConflict(null);

    const result = await login(email, password);

    if (result.success) {
      await finishLogin();
    } else if (result.code === "SESSION_LIMIT" && result.sessionLimit) {
      setSessionConflict(result.sessionLimit);
    } else {
      toast.error(result.error || "Login failed. Please try again.");
    }

    setIsSubmitting(false);
  };

  const continueAndLogoutPrevious = async () => {
    setIsSubmitting(true);
    const result = await login(email, password, { forceNewSession: true });
    if (result.success) {
      setSessionConflict(null);
      toast.success("Previous session ended. You're signed in.");
      await finishLogin();
    } else {
      toast.error(result.error || "Could not take over session");
    }
    setIsSubmitting(false);
  };

  const TRIAL_WHATSAPP_URL =
    "https://wa.me/919182920047?text=Hi%20Massive%20Mentor,%20I%20want%20a%20CRM%20trial.";

  const openTrialWhatsApp = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const w = window.open(TRIAL_WHATSAPP_URL, "_blank", "noopener,noreferrer");
    if (!w) {
      window.location.href = TRIAL_WHATSAPP_URL;
    }
  };

  if (isAuthenticated) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-background">
        <div className="text-muted-foreground text-sm">Opening dashboard…</div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-[#f3f4f6] dark:bg-background px-4 py-8 safe-x safe-bottom">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex px-2.5 py-0.5 rounded border border-border bg-white dark:bg-card text-muted-foreground text-[11px] font-medium mb-3 tracking-wide">
            Customer portal
          </div>
          <h1 className="text-xl sm:text-[1.375rem] font-semibold tracking-tight text-foreground">
            Massive Mentor
          </h1>
          <p className="mt-1.5 text-muted-foreground text-[13px]">
            Sign in to your business CRM workspace
          </p>
        </div>

        <div className="bg-white dark:bg-card border border-border rounded-lg p-5 sm:p-6 shadow-sm">
          {/* Continue with Google */}
          <button
            type="button"
            onClick={() => setGooglePromptOpen(true)}
            disabled={isGoogleSubmitting}
            className="w-full min-h-10 px-4 py-2 border border-border rounded-md bg-card hover:bg-muted text-foreground text-[13px] font-medium flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
          >
            {isGoogleSubmitting ? (
              <div className="w-4 h-4 border-2 border-foreground border-t-transparent rounded-full animate-spin" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>

          {/* Google Quick Modal */}
          {googlePromptOpen && (
            <div className="mt-3 p-3.5 rounded-lg border border-blue-500/20 bg-blue-50/50 dark:bg-blue-950/20 text-left space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                  Google Account Sign-In
                </span>
                <button
                  type="button"
                  onClick={() => setGooglePromptOpen(false)}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  ✕
                </button>
              </div>
              <input
                type="text"
                placeholder="Your Name (e.g. John Doe)"
                value={googleMockName}
                onChange={(e) => setGoogleMockName(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 rounded border border-border bg-white dark:bg-background text-foreground"
              />
              <input
                type="email"
                placeholder="Google Email (e.g. name@gmail.com)"
                value={googleMockEmail}
                onChange={(e) => setGoogleMockEmail(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 rounded border border-border bg-white dark:bg-background text-foreground"
              />
              <button
                type="button"
                onClick={() => handleGoogleAuth(googleMockEmail, googleMockName)}
                disabled={!googleMockEmail.includes("@")}
                className="w-full min-h-8 px-3 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs disabled:opacity-50"
              >
                Sign In with Google
              </button>
            </div>
          )}

          {/* Divider */}
          <div className="relative my-4 text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <span className="relative px-2 bg-white dark:bg-card text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              or sign in with email
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 adaptive-form">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-foreground mb-1.5">
                Email address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="w-full px-3 py-2 text-[13px] h-9 min-h-9 bg-card border border-input-border rounded-md text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                placeholder="you@business.com"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="block text-xs font-medium text-foreground">
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-muted-foreground hover:text-foreground underline"
                >
                  Forgot password?
                </Link>
              </div>
              <PasswordInput
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="w-full px-3 py-2 text-[13px] h-9 min-h-9 bg-card border border-input-border rounded-md text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-9 min-h-9 bg-primary text-primary-foreground text-[13px] font-medium rounded-md hover:bg-primary-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed mt-1 touch-manipulation"
            >
              {isSubmitting ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <Link
              href="/register"
              className="text-primary hover:underline font-semibold touch-manipulation inline align-baseline"
            >
              Create free workspace
            </Link>
          </div>
        </div>

        <p className="text-center text-xs text-muted-foreground mt-8 space-y-1">
          <span className="block">AI-powered business growth platform</span>
          <span className="block text-muted-foreground">
            Each employee must use their own login — sharing accounts is not allowed.
          </span>
        </p>
      </div>

      {/* Concurrent session conflict */}
      {sessionConflict && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="session-limit-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-border bg-card shadow-2xl p-5 sm:p-6">
            <h2 id="session-limit-title" className="text-lg font-semibold text-foreground tracking-tight">
              Account already active
            </h2>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
              This account is already active on another device
              {sessionConflict.maxSessions === 1
                ? " (your plan allows 1 concurrent session)."
                : ` (limit: ${sessionConflict.maxSessions} sessions).`}
            </p>
            {sessionConflict.activeSessions.length > 0 && (
              <ul className="mt-4 space-y-2 max-h-40 overflow-y-auto">
                {sessionConflict.activeSessions.map((s) => (
                  <li
                    key={s.id}
                    className="rounded-xl border border-border bg-background/60 px-3 py-2 text-xs text-muted-foreground"
                  >
                    <div className="text-foreground font-medium">
                      {s.deviceName || "Unknown device"}
                    </div>
                    <div>
                      {s.ipAddress || "—"}
                      {s.locationLabel ? ` · ${s.locationLabel}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-5 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void continueAndLogoutPrevious()}
                className="flex-1 min-h-11 rounded-xl bg-primary text-primary-foreground font-semibold text-sm disabled:opacity-50"
              >
                Continue and log out previous session
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setSessionConflict(null)}
                className="flex-1 min-h-11 rounded-xl border border-border text-muted-foreground text-sm hover:bg-muted"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
