"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import type { AuthResponse } from "@/types/api";
import { toast } from "sonner";

export default function GoogleOAuthCallbackPage() {
  const router = useRouter();
  const { establishSession } = useAuth();
  const [status, setStatus] = useState("Completing Google sign-in…");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");
      const err = params.get("oauth_error");
      if (err) {
        toast.error(err === "access_denied" ? "Google sign-in was cancelled." : `Google sign-in failed: ${err}`);
        router.replace("/login");
        return;
      }
      if (!code) {
        toast.error("Missing Google authentication code.");
        router.replace("/login");
        return;
      }
      try {
        const res = await api.post<AuthResponse & { isNewUser?: boolean }>("/auth/google/exchange", { code });
        if (cancelled) return;
        if (res.success && res.data?.token && res.data?.user) {
          establishSession(res.data.token, res.data.user);
          toast.success(res.data.isNewUser ? "Welcome to Massive Mentor!" : "Signed in with Google!");
          router.replace(res.data.isNewUser ? "/onboarding" : "/dashboard");
          return;
        }
        toast.error(res.error || "Google authentication failed.");
        router.replace("/login");
      } catch {
        if (!cancelled) {
          setStatus("Authentication failed. Redirecting…");
          toast.error("Could not complete Google sign-in.");
          router.replace("/login");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [establishSession, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="text-center space-y-2">
        <div className="mx-auto h-6 w-6 rounded-full border-2 border-neutral-300 border-t-neutral-900 animate-spin" />
        <p className="text-sm text-neutral-700 font-medium">{status}</p>
      </div>
    </div>
  );
}
