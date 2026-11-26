import crypto from "node:crypto";
import { env } from "../config/env.js";

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const EXCHANGE_TTL_MS = 60 * 1000; // 60 seconds
const consumedExchangeNonces = new Set<string>();

export interface VerifiedGoogleIdentity {
  email: string;
  name: string | null;
  googleId: string;
}

export function getGoogleOAuthConfig() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const configuredRedirectUri = (process.env.GOOGLE_REDIRECT_URI || "").trim();
  return {
    clientId,
    clientSecret,
    configuredRedirectUri,
    isConfigured: Boolean(clientId && clientSecret),
  };
}

function signHmacPayload(payload: Record<string, unknown>, purpose: string): string {
  const encoded = Buffer.from(JSON.stringify({ ...payload, purpose }), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", `${env.JWT_SECRET}:${purpose}`)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyHmacPayload<T extends Record<string, unknown>>(token: string, purpose: string, maxAgeMs: number): T {
  const parts = String(token || "").split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error("Invalid OAuth token format");
  }
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", `${env.JWT_SECRET}:${purpose}`)
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new Error("Invalid OAuth token signature");
  }

  const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T & {
    purpose?: string;
    iat?: number;
  };
  if (parsed.purpose !== purpose || typeof parsed.iat !== "number") {
    throw new Error("Invalid OAuth token claims");
  }
  if (Date.now() - parsed.iat > maxAgeMs) {
    throw new Error("OAuth token expired");
  }
  return parsed;
}

export function resolveSafeFrontendOrigin(rawOrigin?: string | null): string {
  const fallback = "http://localhost:3005";
  const candidate = (rawOrigin || "").trim().replace(/\/$/, "");
  if (!candidate) return fallback;
  try {
    const u = new URL(candidate);
    const allowedHosts = new Set([
      "localhost",
      "127.0.0.1",
      "crm.massivementor.in",
      "app.massivementor.in",
      "demo.massivementor.in",
    ]);
    for (const raw of [env.FRONTEND_URL, env.APP_URL, env.CUSTOMER_APP_URL, env.CORS_ORIGINS]) {
      if (!raw) continue;
      for (const part of String(raw).split(",")) {
        try {
          const parsed = new URL(part.trim());
          allowedHosts.add(parsed.hostname.toLowerCase());
        } catch {
          /* ignore */
        }
      }
    }
    if ((u.protocol === "http:" || u.protocol === "https:") && allowedHosts.has(u.hostname.toLowerCase())) {
      return u.origin;
    }
  } catch {
    /* ignore */
  }
  return fallback;
}

export function buildGoogleAuthorizeUrl(params: {
  origin: string;
  redirectUri: string;
}): string {
  const { clientId, isConfigured } = getGoogleOAuthConfig();
  if (!isConfigured) {
    throw new Error("Google OAuth client credentials are not configured");
  }
  const state = signHmacPayload(
    {
      nonce: crypto.randomBytes(16).toString("hex"),
      origin: params.origin,
      redirectUri: params.redirectUri,
      iat: Date.now(),
    },
    "google_oauth_state"
  );
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");
  url.searchParams.set("access_type", "online");
  return url.toString();
}

export function verifyGoogleOAuthState(state: string): { origin: string; redirectUri: string } {
  const parsed = verifyHmacPayload<{ origin: string; redirectUri: string }>(
    state,
    "google_oauth_state",
    STATE_TTL_MS
  );
  if (!parsed.origin || !parsed.redirectUri) {
    throw new Error("Missing OAuth state context");
  }
  return { origin: parsed.origin, redirectUri: parsed.redirectUri };
}

export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
  const { clientId } = getGoogleOAuthConfig();
  if (!idToken || typeof idToken !== "string") {
    throw new Error("Missing Google ID token");
  }
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
  if (!res.ok) {
    throw new Error("Google ID token verification failed");
  }
  const info = (await res.json()) as {
    aud?: string;
    email?: string;
    email_verified?: string | boolean;
    name?: string;
    sub?: string;
  };
  if (clientId && info.aud !== clientId) {
    throw new Error("Google token audience mismatch");
  }
  const verified = info.email_verified === true || info.email_verified === "true";
  if (!verified || !info.email || !info.sub) {
    throw new Error("Google account email is not verified");
  }
  return {
    email: info.email.toLowerCase().trim(),
    name: info.name?.trim() || null,
    googleId: info.sub,
  };
}

export async function exchangeGoogleCodeAndVerify(params: {
  code: string;
  redirectUri: string;
}): Promise<VerifiedGoogleIdentity> {
  const { clientId, clientSecret, isConfigured } = getGoogleOAuthConfig();
  if (!isConfigured) {
    throw new Error("Google OAuth is not configured");
  }
  const body = new URLSearchParams({
    code: params.code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
  });
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    id_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenJson.id_token) {
    throw new Error(tokenJson.error_description || tokenJson.error || "Google token exchange failed");
  }
  return verifyGoogleIdToken(tokenJson.id_token);
}

export function createOAuthExchangeCode(authResult: unknown): string {
  const nonce = crypto.randomBytes(16).toString("hex");
  return signHmacPayload({ nonce, authResult, iat: Date.now() }, "google_oauth_exchange");
}

export function consumeOAuthExchangeCode<T = unknown>(code: string): T {
  const parsed = verifyHmacPayload<{ nonce: string; authResult: T }>(
    code,
    "google_oauth_exchange",
    EXCHANGE_TTL_MS
  );
  if (!parsed.nonce || consumedExchangeNonces.has(parsed.nonce)) {
    throw new Error("OAuth exchange code already used or invalid");
  }
  consumedExchangeNonces.add(parsed.nonce);
  if (consumedExchangeNonces.size > 5000) {
    consumedExchangeNonces.clear();
  }
  return parsed.authResult;
}
