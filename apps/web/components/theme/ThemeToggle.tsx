"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { PORTAL_TOKENS, PORTAL_USER_KEYS } from "@/lib/portal-config";
import { THEME_STORAGE_KEY, normalizeTheme, type ThemePreference } from "@/lib/theme";

/** Prefer CRM token; fall back to Super Admin platform token. */
function resolveAuthToken(crmToken: string | null | undefined): {
  token: string | null;
  portal: "customer" | "admin";
} {
  if (crmToken) return { token: crmToken, portal: "customer" };
  if (typeof window === "undefined") return { token: null, portal: "customer" };
  try {
    const admin = localStorage.getItem(PORTAL_TOKENS.admin);
    if (admin) return { token: admin, portal: "admin" };
  } catch {
    /* ignore */
  }
  return { token: null, portal: "customer" };
}

function writeThemeToUserStore(pref: ThemePreference, portal: "customer" | "admin") {
  const key = portal === "admin" ? PORTAL_USER_KEYS.admin : PORTAL_USER_KEYS.customer;
  try {
    const stored = localStorage.getItem(key);
    if (stored) {
      const parsed = JSON.parse(stored) as Record<string, unknown>;
      parsed.themePreference = pref;
      localStorage.setItem(key, JSON.stringify(parsed));
    }
  } catch {
    /* ignore */
  }
  // Always keep shared next-themes key in sync
  try {
    localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    /* ignore */
  }
}

const OPTIONS: {
  value: ThemePreference;
  label: string;
  icon: React.ReactNode;
  description: string;
}[] = [
  {
    value: "light",
    label: "Light",
    description: "Clean light interface",
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
        />
      </svg>
    ),
  },
  {
    value: "dark",
    label: "Dark",
    description: "Easy on the eyes",
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
        />
      </svg>
    ),
  },
  {
    value: "system",
    label: "System",
    description: "Match your OS settings",
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
        />
      </svg>
    ),
  },
];

function ThemeIcon({ preference }: { preference: ThemePreference }) {
  if (preference === "light") {
    return (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
        />
      </svg>
    );
  }
  if (preference === "system") {
    return (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
        />
      </svg>
    );
  }
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
      />
    </svg>
  );
}

function persistTheme(pref: ThemePreference, crmToken: string | null) {
  const { token, portal } = resolveAuthToken(crmToken);
  writeThemeToUserStore(pref, portal);
  if (!token) return;
  const req =
    portal === "admin"
      ? api.platformPatchThemePreference(pref, token)
      : api.patchThemePreference(pref, token);
  void req
    .then((res) => {
      if (!res.success) return;
      writeThemeToUserStore(pref, portal);
    })
    .catch(() => {
      /* keep local */
    });
}

/**
 * Header and sidebar theme control — uses next-themes directly so it always works
 * even if ThemeSync context is missing. Persists to API when logged in.
 */
export function ThemeToggle({
  className = "",
  showLabel = true,
  placement = "auto",
}: {
  className?: string;
  /** Show "Theme" text next to icon on sm+ screens */
  showLabel?: boolean;
  /** Force menu placement upwards or downwards */
  placement?: "top" | "bottom" | "auto";
}) {
  const { theme, setTheme } = useTheme();
  const { token } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [effectivePlacement, setEffectivePlacement] = useState<"top" | "bottom">(
    placement === "top" ? "top" : "bottom"
  );
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;

    if (placement === "top") {
      setEffectivePlacement("top");
    } else if (placement === "bottom") {
      setEffectivePlacement("bottom");
    } else if (ref.current && typeof window !== "undefined") {
      const rect = ref.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      if (spaceBelow < 250 && spaceAbove > spaceBelow) {
        setEffectivePlacement("top");
      } else {
        setEffectivePlacement("bottom");
      }
    }

    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, placement]);

  const preference = normalizeTheme(theme);

  const apply = (next: ThemePreference) => {
    setTheme(next);
    persistTheme(next, token);
    setOpen(false);
  };

  const isFullWidth = className.includes("w-full");

  return (
    <div className={`relative ${className}`} ref={ref} data-testid="theme-toggle">
      {isFullWidth ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center justify-between w-full min-h-11 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground transition-colors focus-ring touch-manipulation shadow-sm select-none"
          aria-label="Theme settings"
          aria-haspopup="menu"
          aria-expanded={open}
          title="Theme — Light, Dark, or System"
          data-testid="theme-toggle-button"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-background text-foreground shrink-0">
              {mounted ? <ThemeIcon preference={preference} /> : <ThemeIcon preference="system" />}
            </span>
            <div className="flex flex-col text-left leading-tight truncate">
              <span className="text-xs font-semibold text-foreground">Theme</span>
              <span className="text-[11px] font-medium text-violet-600 dark:text-violet-300 capitalize truncate">
                {mounted ? preference : "system"}
              </span>
            </div>
          </div>
          <svg
            className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden
          >
            {effectivePlacement === "top" ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            )}
          </svg>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 min-h-10 px-2 sm:px-2.5 rounded-xl border border-border bg-card text-foreground hover:bg-muted focus-ring transition-colors touch-manipulation select-none"
          aria-label="Theme"
          aria-haspopup="menu"
          aria-expanded={open}
          title="Theme — Light, Dark, or System"
          data-testid="theme-toggle-button"
        >
          {mounted ? <ThemeIcon preference={preference} /> : <ThemeIcon preference="system" />}
          {showLabel && (
            <span className="hidden sm:inline text-xs font-semibold text-foreground">Theme</span>
          )}
        </button>
      )}

      {open && (
        <div
          className={`absolute z-[90] rounded-xl border border-border bg-card text-foreground shadow-2xl transition-all duration-150 flex flex-col ${
            effectivePlacement === "top"
              ? "bottom-full mb-2 left-0 right-0 sm:right-auto sm:w-64"
              : isFullWidth
              ? "top-full mt-2 left-0 right-0 sm:right-auto sm:w-64"
              : "top-full mt-2 right-0 w-64"
          } max-h-[calc(100vh-140px)] sm:max-h-80 overflow-y-auto overscroll-contain`}
          style={{ WebkitOverflowScrolling: "touch" }}
          role="menu"
          aria-label="Theme settings"
          data-testid="theme-toggle-menu"
        >
          <div className="px-3.5 py-2.5 border-b border-border bg-muted/60 sticky top-0 z-10 backdrop-blur flex items-center justify-between shrink-0">
            <span className="text-xs font-bold text-foreground uppercase tracking-wider">
              Theme Settings
            </span>
            <span className="text-[11px] font-semibold text-violet-600 dark:text-violet-300 capitalize bg-violet-500/10 px-1.5 py-0.5 rounded border border-violet-500/20">
              {mounted ? preference : "system"} active
            </span>
          </div>

          <div className="p-1.5 space-y-1">
            {OPTIONS.map((opt) => {
              const active = mounted && preference === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => apply(opt.value)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all ${
                    active
                      ? "bg-violet-500/15 dark:bg-violet-400/20 text-foreground font-semibold border border-violet-500/30 shadow-sm"
                      : "text-foreground hover:bg-muted font-medium"
                  }`}
                  data-testid={`theme-option-${opt.value}`}
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border shrink-0 transition-colors ${
                      active
                        ? "border-violet-500/40 bg-violet-600 text-white shadow-sm"
                        : "border-border bg-background text-foreground/80"
                    }`}
                  >
                    {opt.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-foreground">{opt.label}</span>
                      {active && (
                        <span className="text-[10px] font-bold text-violet-700 dark:text-violet-200 uppercase tracking-wider">
                          Active
                        </span>
                      )}
                    </div>
                    <span className="block text-xs text-foreground/75 dark:text-foreground/70 mt-0.5 leading-snug">
                      {opt.description}
                    </span>
                  </div>
                  {active && (
                    <svg
                      className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 ml-1"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      aria-hidden
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** Full Appearance settings radio group */
export function ThemePreferencePicker({
  className = "",
  showDescriptions = true,
}: {
  className?: string;
  showDescriptions?: boolean;
}) {
  const { theme, setTheme } = useTheme();
  const { token } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const preference = mounted ? normalizeTheme(theme) : "system";

  const apply = (next: ThemePreference) => {
    setTheme(next);
    persistTheme(next, token);
  };

  return (
    <fieldset className={className} data-testid="theme-preference-picker">
      <legend className="text-sm font-semibold text-foreground mb-3">Theme</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {OPTIONS.map((opt) => {
          const active = preference === opt.value;
          return (
            <label
              key={opt.value}
              className={`relative flex cursor-pointer flex-col gap-2.5 rounded-xl border p-4 transition-all focus-within:ring-2 focus-within:ring-ring ${
                active
                  ? "border-2 border-violet-600 dark:border-violet-400 bg-violet-500/10 dark:bg-violet-400/15 shadow-sm"
                  : "border-border bg-card hover:border-violet-400/50 hover:bg-muted/60"
              }`}
            >
              <input
                type="radio"
                name="theme-preference"
                value={opt.value}
                checked={active}
                onChange={() => apply(opt.value)}
                className="sr-only"
              />
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border shrink-0 transition-colors ${
                    active
                      ? "border-violet-500/40 bg-violet-600 text-white shadow-sm"
                      : "border-border bg-background text-foreground/80"
                  }`}
                >
                  {opt.icon}
                </span>
                <span className="font-semibold text-foreground text-sm">{opt.label}</span>
                {opt.value === "system" && (
                  <span className="ml-auto text-[10px] uppercase tracking-wide text-foreground/70 font-bold bg-muted px-1.5 py-0.5 rounded border border-border">
                    Default
                  </span>
                )}
                {active && opt.value !== "system" && (
                  <span className="ml-auto text-[10px] uppercase tracking-wide text-violet-700 dark:text-violet-300 font-bold bg-violet-500/10 px-1.5 py-0.5 rounded">
                    Active
                  </span>
                )}
              </div>
              {showDescriptions && (
                <p className="text-xs text-foreground/80 dark:text-foreground/75 leading-relaxed pl-0.5">
                  {opt.description}
                </p>
              )}
              {active && (
                <span className="absolute top-3 right-3 h-2.5 w-2.5 rounded-full bg-violet-600 dark:bg-violet-400 ring-2 ring-background" aria-hidden />
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
