import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * One account across the FLAME PH ecosystem. flameph.org is the hub: other sites ask it "who is this visitor?"
 * (/sso/authorize) and tell it "this visitor just signed in here" (/sso/establish). Messages are short-lived tokens
 * signed with SSO_SECRET, a long random value shared by every site's Vercel project. Accounts are matched by
 * verified email; each site keeps its own Supabase project.
 */

export const HUB = "flameph";

/**
 * `secretEnv`: a site that has its own shared secret instead of SSO_SECRET (the same value is set in both projects).
 * `legacySecret`: until the site's own secret is set, the old shared SSO_SECRET still works (Phase 10A changeover).
 * `v2`: the site uses one-time tickets bound to the visitor's browser (Phase 10A) instead of tokens in the address.
 * `v1Changeover`: while a site moves to v2, its old token-in-the-address sign-in still works for requests that don't
 *   carry the v2 check (state + nonce), so nothing breaks whichever side goes live first. Remove once the site's v2
 *   sign-in is live. (Used for Manager's Pizza 6 Dec 2026; removed the same day on the owner's GO.)
 * `badges: false`: the site shows no cross-site badges, so it gets no badge notices.
 */
type Client = { callback: string; origins: string[]; secretEnv?: string; legacySecret?: boolean; v2?: boolean; v1Changeover?: boolean; badges?: false };
export const CLIENTS: Record<string, Client> = {
  flamepos: {
    callback: "https://pos.flameph.org/auth/flame",
    origins: ["https://pos.flameph.org"],
    secretEnv: "SSO_SECRET_FLAMEPOS",
  },
  marketplaceph: {
    callback: "https://www.marketplaceph.com/auth/flame",
    origins: ["https://www.marketplaceph.com", "https://marketplaceph.com"],
    secretEnv: "SSO_SECRET_MARKETPLACEPH", legacySecret: true, v2: true,
  },
  negosyodepot: {
    callback: "https://www.negosyodepot.com/auth/flame",
    origins: ["https://www.negosyodepot.com", "https://negosyodepot.com"],
    secretEnv: "SSO_SECRET_NEGOSYODEPOT", legacySecret: true, v2: true,
  },
  managerspizza: {
    callback: "https://www.managerspizza.com/auth/flame",
    origins: ["https://www.managerspizza.com", "https://managerspizza.com"],
    secretEnv: "SSO_SECRET_MANAGERSPIZZA", v2: true, badges: false,
  },
  flamephpages: {
    callback: "https://pages.flameph.org/auth/flame",
    origins: ["https://pages.flameph.org"],
    secretEnv: "SSO_SECRET_FLAMEPHPAGES",
  },
};

/**
 * Preview testing only. On a Vercel Preview deployment of this site (VERCEL_ENV=preview), a site's own preview may sign
 * in here instead of its live address: set SSO_PREVIEW_ORIGIN_<SITE> (for example SSO_PREVIEW_ORIGIN_NEGOSYODEPOT) to
 * that preview's fixed https address. The site then gets only that address (callback + return). Production never
 * reads these, so www.flameph.org only ever returns visitors to the real sites.
 */
export function previewClients(clients: Record<string, Client>, env: Record<string, string | undefined> = process.env): Record<string, Client> {
  if (env.VERCEL_ENV !== "preview") return clients;
  const out: Record<string, Client> = {};
  for (const [name, c] of Object.entries(clients)) {
    let origin: string | null = null;
    try {
      const u = new URL(env[`SSO_PREVIEW_ORIGIN_${name.toUpperCase()}`] ?? "");
      if (u.protocol === "https:" && !u.username && !u.password) origin = u.origin;
    } catch {}
    out[name] = origin ? { ...c, callback: `${origin}/auth/flame`, origins: [origin] } : c;
  }
  return out;
}
Object.assign(CLIENTS, previewClients(CLIENTS));

export type SsoClaims = { iss: string; aud: string; email: string; name?: string; iat: number; exp: number };

/** The secret shared with one site (its own, or SSO_SECRET). */
const strong = (s: string | undefined) => (s && s.length >= 32 ? s : null); // refuse to run with a missing or weak secret
const secret = (client?: string) => {
  const c = client ? CLIENTS[client] : undefined;
  if (!c?.secretEnv) return strong(process.env.SSO_SECRET);
  // A site's own secret, once set, is the only one accepted for it (so the other site can't pass as it).
  return strong(process.env[c.secretEnv]) ?? (c.legacySecret ? strong(process.env.SSO_SECRET) : null);
};
export const isV2 = (client: string) => !!CLIENTS[client]?.v2;
/** The site still accepts the old token-in-the-address sign-in (only during its move to v2). */
export const acceptsV1 = (client: string) => !!CLIENTS[client] && (!CLIENTS[client].v2 || !!CLIENTS[client].v1Changeover);
export const ssoEnabled = (client?: string) => secret(client) !== null;
/** The site at the other end of a token: the audience when the hub signs, the issuer when a site signs. */
const peer = (c: { iss?: string; aud: string }) => (c.aud === HUB ? c.iss : c.aud);

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const mac = (key: string, data: string) => createHmac("sha256", key).update(data).digest();

export function signToken(c: Omit<SsoClaims, "iat" | "exp">, ttlSeconds = 120): string {
  const key = secret(peer(c));
  if (!key) throw new Error("SSO secret is not set");
  const now = Math.floor(Date.now() / 1000);
  const body = b64(JSON.stringify({ ...c, email: c.email.toLowerCase(), iat: now, exp: now + ttlSeconds }));
  return `v1.${body}.${b64(mac(key, body))}`;
}

export function verifyToken(token: string, expect: { iss?: string; aud: string }): SsoClaims | null {
  const key = secret(peer(expect));
  const [v, body, sig] = token.split(".");
  if (!key || v !== "v1" || !body || !sig) return null;
  const want = mac(key, body);
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const c = JSON.parse(Buffer.from(body, "base64url").toString()) as SsoClaims;
    const now = Math.floor(Date.now() / 1000);
    if (c.aud !== expect.aud || (expect.iss && c.iss !== expect.iss) || !(c.exp > now) || c.iat > now + 30) return null;
    if (typeof c.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return null;
    return c;
  } catch {
    return null;
  }
}

/** A return address is allowed only on a known site of that client. */
export function allowedReturn(client: string, url: string | null): string | null {
  const c = CLIENTS[client];
  if (!c || !url) return null;
  try {
    const u = new URL(url);
    return c.origins.includes(u.origin) ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Signs the visitor into this site as the account with this verified email, creating it if needed.
 * `admin` is the service-role client; `session` is the cookie-bound client that receives the session.
 */
export async function signInByEmail(admin: SupabaseClient, session: SupabaseClient, email: string, name?: string): Promise<boolean> {
  const created = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: name ? { full_name: name } : {} });
  if (created.error && !/already|registered|exists/i.test(created.error.message)) return false;
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const hash = link.data?.properties?.hashed_token;
  if (link.error || !hash) return false;
  const { error } = await session.auth.verifyOtp({ token_hash: hash, type: "magiclink" });
  return !error;
}

/**
 * A server-to-server message from one FLAME PH site to this hub (for example the Pages app reporting a new lead).
 * Signed with that site's shared secret, but over "<purpose>.<body>" so a message can never pass as a sign-in token
 * (and a sign-in token can never pass as a message). Short-lived; the receiver must also be safe to call twice.
 */
export function verifySiteMessage(client: string, purpose: string, token: string): Record<string, unknown> | null {
  const key = secret(client);
  const [v, body, sig] = (token ?? "").split(".");
  if (!key || v !== "v1" || !body || !sig || !/^[a-z-]+$/.test(purpose)) return null;
  const want = mac(key, `${purpose}.${body}`);
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const c = JSON.parse(Buffer.from(body, "base64url").toString()) as Record<string, unknown>;
    const now = Math.floor(Date.now() / 1000);
    if (c.iss !== client || c.aud !== HUB || c.typ !== purpose) return null;
    if (typeof c.exp !== "number" || typeof c.iat !== "number" || !(c.exp > now) || c.iat > now + 30 || c.exp - c.iat > 600) return null;
    return c;
  } catch {
    return null;
  }
}

/** Signs a message from this hub to one site (a notice such as "drop this member's badge"). Same format as site messages. */
export function signHubMessage(client: string, purpose: string, claims: Record<string, unknown>, ttlSeconds = 120): string | null {
  const key = secret(client);
  if (!key || !/^[a-z-]+$/.test(purpose)) return null;
  const now = Math.floor(Date.now() / 1000);
  const body = b64(JSON.stringify({ ...claims, iss: HUB, aud: client, typ: purpose, iat: now, exp: now + ttlSeconds }));
  return `v1.${body}.${b64(mac(key, `${purpose}.${body}`))}`;
}
