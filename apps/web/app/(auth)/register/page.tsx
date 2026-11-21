"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { PasswordInput } from "@/components/ui/PasswordInput";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [googlePromptOpen, setGooglePromptOpen] = useState(false);
  const [googleMockEmail, setGoogleMockEmail] = useState("");
  const [googleMockName, setGoogleMockName] = useState("");

  const { register, loginWithGoogle, isAuthenticated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isAuthenticated) {
      router.replace("/onboarding");
    }
  }, [isAuthenticated, router]);

  // Compute password strength
  const getPasswordStrength = (pwd: string) => {
    if (!pwd) return { score: 0, label: "", color: "bg-border" };
    let score = 0;
    if (pwd.length >= 8) score += 1;
    if (/[A-Z]/.test(pwd)) score += 1;
    if (/[0-9]/.test(pwd)) score += 1;
    if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

    if (score <= 1) return { score: 1, label: "Weak", color: "bg-rose-500", width: "w-1/4" };
    if (score === 2) return { score: 2, label: "Fair", color: "bg-amber-500", width: "w-2/4" };
    if (score === 3) return { score: 3, label: "Good", color: "bg-blue-500", width: "w-3/4" };
    return { score: 4, label: "Strong", color: "bg-emerald-500", width: "w-full" };
  };

  const strength = getPasswordStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email.trim() || !email.includes("@")) {
      toast.error("Please enter a valid work email address");
      return;
    }
    if (password.length < 8) {
      toast.error("Password must be at least 8 characters long");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await register(email.trim(), password, name.trim(), {
        businessName: businessName.trim() || undefined,
      });

      if (res.success) {
        toast.success("Workspace created! Welcome to Massive Mentor.");
        router.push("/onboarding");
      } else {
        toast.error(res.error || "Registration failed. Please try again.");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to register account");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleAuth = async (googleEmail?: string, googleName?: string) => {
    setIsGoogleSubmitting(true);
    try {
      const targetEmail = googleEmail || email || "user@example.com";
      const targetName = googleName || name || "User";

      const res = await loginWithGoogle({
        email: targetEmail,
        name: targetName,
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

  return (
    <div className="min-h-dvh flex items-center justify-center bg-[#f8fafc] dark:bg-background px-4 py-10 safe-x safe-bottom">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-violet-500/20 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 text-xs font-semibold mb-3.5 tracking-wide shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
            Free Plan · Instant Activation
          </div>
          <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-foreground">
            Get started with Massive Mentor
          </h1>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            Create your customized business CRM workspace in under 60 seconds.
          </p>
        </div>

        {/* Card */}
        <div className="bg-card border border-border/80 shadow-xl shadow-black/5 dark:shadow-none rounded-2xl p-6 sm:p-8">
          {/* Google OAuth Button */}
          <button
            type="button"
            onClick={() => setGooglePromptOpen(true)}
            disabled={isGoogleSubmitting || isSubmitting}
            className="w-full min-h-12 flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl border border-border bg-white dark:bg-card text-foreground font-semibold text-sm hover:bg-slate-50 dark:hover:bg-accent/40 active:scale-[0.99] transition-all shadow-sm"
          >
            {isGoogleSubmitting ? (
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            ) : (
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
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

          {/* Google Quick Modal (for environments without third-party popups) */}
          {googlePromptOpen && (
            <div className="mt-4 p-4 rounded-xl border border-blue-500/20 bg-blue-50/50 dark:bg-blue-950/20 text-left space-y-3">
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
                className="w-full text-xs px-3 py-2 rounded-lg border border-border bg-white dark:bg-background text-foreground"
              />
              <input
                type="email"
                placeholder="Google Email (e.g. name@gmail.com)"
                value={googleMockEmail}
                onChange={(e) => setGoogleMockEmail(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-lg border border-border bg-white dark:bg-background text-foreground"
              />
              <button
                type="button"
                onClick={() => handleGoogleAuth(googleMockEmail, googleMockName)}
                disabled={!googleMockEmail.includes("@")}
                className="w-full min-h-9 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs disabled:opacity-50"
              >
                Confirm & Continue
              </button>
            </div>
          )}

          {/* Divider */}
          <div className="relative my-6 text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <span className="relative px-3 bg-card text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              or register with work email
            </span>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aditya Sharma"
                className="w-full min-h-11 px-3.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 transition-all placeholder:text-muted-foreground/60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Business / Company Name
              </label>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Apex Realty / Prime Marketing"
                className="w-full min-h-11 px-3.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 transition-all placeholder:text-muted-foreground/60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Work Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full min-h-11 px-3.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 transition-all placeholder:text-muted-foreground/60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Password
              </label>
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
                className="w-full min-h-11 text-sm rounded-xl border-border focus:border-violet-500"
              />
              {/* Strength indicator */}
              {password.length > 0 && (
                <div className="mt-2 space-y-1">
                  <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${strength.color} ${strength.width}`}
                    />
                  </div>
                  <div className="flex justify-between items-center text-[11px] text-muted-foreground">
                    <span>Password strength: <strong className="text-foreground">{strength.label}</strong></span>
                    <span>Min. 8 characters</span>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting || isGoogleSubmitting}
                className="w-full min-h-12 flex items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-700 active:scale-[0.99] text-white font-semibold text-sm shadow-md shadow-violet-500/20 transition-all disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Setting up your workspace…</span>
                  </>
                ) : (
                  <span>Create Workspace — Free</span>
                )}
              </button>
            </div>

            <p className="text-[11px] text-center text-muted-foreground leading-relaxed px-2">
              By creating an account, you agree to Massive Mentor&apos;s{" "}
              <a href="https://massivementor.in/terms" target="_blank" rel="noreferrer" className="underline hover:text-foreground">
                Terms of Service
              </a>{" "}
              and{" "}
              <a href="https://massivementor.in/privacy" target="_blank" rel="noreferrer" className="underline hover:text-foreground">
                Privacy Policy
              </a>.
            </p>
          </form>

          {/* Footer inside card */}
          <div className="mt-6 pt-5 border-t border-border/60 text-center">
            <p className="text-xs text-muted-foreground">
              Already have a workspace?{" "}
              <Link href="/login" className="font-semibold text-violet-600 dark:text-violet-400 hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        </div>

        {/* Feature highlight badges */}
        <div className="mt-8 grid grid-cols-3 gap-2 text-center text-[11px] text-muted-foreground">
          <div className="p-2 rounded-lg bg-white/60 dark:bg-card/40 border border-border/50">
            ✓ 2 Free Team Seats
          </div>
          <div className="p-2 rounded-lg bg-white/60 dark:bg-card/40 border border-border/50">
            ✓ 500 Leads Included
          </div>
          <div className="p-2 rounded-lg bg-white/60 dark:bg-card/40 border border-border/50">
            ✓ No Credit Card
          </div>
        </div>
      </div>
    </div>
  );
}
