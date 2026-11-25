"use client";

import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import Link from "next/link";
import { toast } from "sonner";

/**
 * Landing never hard-blocks on auth bootstrap.
 * If session exists, redirect to dashboard after init — otherwise show marketing immediately.
 */
export default function LandingPage() {
  const { isAuthenticated, isLoading, loginWithGoogle } = useAuth();
  const router = useRouter();
  const [googlePromptOpen, setGooglePromptOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState("");
  const [googleName, setGoogleName] = useState("");
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace("/dashboard");
    }
  }, [isAuthenticated, isLoading, router]);

  const handleGoogleAuth = async (email?: string, name?: string) => {
    setIsGoogleSubmitting(true);
    try {
      const res = await loginWithGoogle({
        email: email || googleEmail || "user@example.com",
        name: name || googleName || "User",
      });
      if (res.success) {
        toast.success("Signed in with Google!");
        if (res.isNewUser) {
          router.push("/onboarding");
        } else {
          router.push("/dashboard");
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

  // Authenticated users briefly see redirect cue; never infinite Loading
  if (isAuthenticated && !isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground text-sm">Opening dashboard…</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <nav className="border-b border-border bg-card/60 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-500 flex items-center justify-center text-white font-bold text-sm shadow-md shadow-violet-500/20">
              M
            </span>
            <div className="font-semibold tracking-tight text-xl">Massive Mentor</div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-sm font-medium px-4 py-2 rounded-lg hover:bg-muted transition-colors text-foreground"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="text-sm bg-violet-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-violet-700 shadow-sm shadow-violet-500/20 transition-all"
            >
              Get Started Free
            </Link>
          </div>
        </div>
      </nav>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-400 text-xs font-semibold tracking-wider uppercase mb-8">
            <span className="w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
            AI Business CRM OS · Free Plan Available
          </div>

          <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight leading-[1.08] mb-6">
            Grow your business
            <br />
            <span className="bg-gradient-to-r from-violet-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
              with an AI mentor.
            </span>
          </h1>

          <p className="text-lg sm:text-xl text-muted-foreground mb-10 max-w-2xl mx-auto leading-relaxed">
            Multi-tenant CRM, visual sales pipelines, WhatsApp integration, and automated AI sales intelligence — tailored to your industry in minutes.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 max-w-md mx-auto">
            <Link
              href="/register"
              className="w-full sm:w-auto px-8 py-3.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-semibold text-base shadow-lg shadow-violet-500/25 active:scale-95 transition-all flex items-center justify-center gap-2"
            >
              <span>Create Free Account</span>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </Link>

            <Link
              href="/login"
              className="w-full sm:w-auto px-8 py-3.5 border border-border hover:bg-card rounded-xl font-semibold text-base transition-colors flex items-center justify-center"
            >
              Sign In
            </Link>
          </div>

          {/* Continue with Google */}
          <div className="mt-4 flex flex-col items-center">
            <button
              type="button"
              onClick={() => setGooglePromptOpen(true)}
              disabled={isGoogleSubmitting}
              className="inline-flex items-center gap-2.5 px-6 py-2.5 rounded-xl border border-border bg-card/80 hover:bg-card text-foreground text-sm font-medium transition-all shadow-xs"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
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
              <span>Continue with Google</span>
            </button>

            {googlePromptOpen && (
              <div className="mt-4 p-4 rounded-xl border border-blue-500/20 bg-blue-50/50 dark:bg-blue-950/20 text-left space-y-3 w-full max-w-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                    Google Quick Sign-In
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
                  value={googleName}
                  onChange={(e) => setGoogleName(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-lg border border-border bg-white dark:bg-background text-foreground"
                />
                <input
                  type="email"
                  placeholder="Google Email (e.g. name@gmail.com)"
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-lg border border-border bg-white dark:bg-background text-foreground"
                />
                <button
                  type="button"
                  onClick={() => handleGoogleAuth(googleEmail, googleName)}
                  disabled={!googleEmail.includes("@")}
                  className="w-full min-h-9 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs disabled:opacity-50"
                >
                  Continue to Workspace
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-6 mt-12 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="text-emerald-500">✓</span> Free Forever Plan
            </span>
            <span className="flex items-center gap-1.5">
              <span className="text-emerald-500">✓</span> No credit card required
            </span>
            <span className="flex items-center gap-1.5">
              <span className="text-emerald-500">✓</span> Instant setup in 60 seconds
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
