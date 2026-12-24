// Phase 7 Step 11: chat.flameph.org, the full chat app. It is the SAME website at a second address: same sign-in,
// same database, same chats, unread counts and call history. Nothing is copied. On the chat address the site shows
// only the chat screens, full size (owner's plan, approved 24 Dec 2026).
//
// Addresses match one to one, so moving between the two keeps the same chat open:
//   flameph.org/messages            <-> chat.flameph.org/
//   flameph.org/messages/<chat>     <-> chat.flameph.org/c/<chat>
//   flameph.org/messages/g/<group>  <-> chat.flameph.org/g/<group>
//   flameph.org/messages/calls      <-> chat.flameph.org/calls
//   flameph.org/messages/settings   <-> chat.flameph.org/settings
// The plain /messages/... addresses also work on the chat address (every link inside the chat screens uses them).

/** Header the middleware puts on every request to the chat address, so the page shows the chat app's own frame. */
export const CHAT_APP_HEADER = "x-flame-chat-app";

/** The chat address is any host that starts with "chat." (chat.flameph.org live; chat.localhost for local tests). */
export function isChatHost(host: string | null | undefined): boolean {
  return /^chat\.[a-z0-9.-]+(:\d+)?$/i.test((host ?? "").trim());
}

const SHORT: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^\/?$/, () => "/messages"],
  [/^\/c\/([0-9a-f-]{36})\/?$/i, (m) => `/messages/${m[1]}`],
  [/^\/g\/([0-9a-f-]{36})(\/info)?\/?$/i, (m) => `/messages/g/${m[1]}${m[2] ?? ""}`],
  [/^\/(calls|settings|new-group)\/?$/, (m) => `/messages/${m[1]}`],
  [/^\/join\/([A-Za-z0-9_-]{4,64})\/?$/, (m) => `/messages/join/${m[1]}`],
];

/** Paths on the chat address that are served as they are (the chat screens' own links, sign-in, files, the API). */
export function isChatPassThrough(path: string): boolean {
  return /^\/(messages|login|join-free|auth|sso|api|_next|brand|icons|sounds|account\/(consent|password))(\/|$)/.test(path) ||
    /^\/(manifest\.webmanifest|favicon\.ico|robots\.txt|sw\.js|push-sw\.js|offline\.html)$/.test(path) || /\.[a-z0-9]{2,5}$/i.test(path);
}

/** The /messages page a short chat address means, or null when it isn't one. */
export function chatAppInternalPath(path: string): string | null {
  for (const [re, to] of SHORT) {
    const m = path.match(re);
    if (m) return to(m);
  }
  return null;
}

/** The short chat-address path for a /messages page ("/messages/abc" -> "/c/abc"), or null for anything else. */
export function chatAppShortPath(path: string): string | null {
  if (path === "/messages" || path === "/messages/") return "/";
  let m = path.match(/^\/messages\/g\/([0-9a-f-]{36})(\/info)?$/i);
  if (m) return `/g/${m[1]}${m[2] ?? ""}`;
  m = path.match(/^\/messages\/(calls|settings|new-group)$/);
  if (m) return `/${m[1]}`;
  m = path.match(/^\/messages\/join\/([A-Za-z0-9_-]{4,64})$/);
  if (m) return `/join/${m[1]}`;
  m = path.match(/^\/messages\/([0-9a-f-]{36})$/i);
  if (m) return `/c/${m[1]}`;
  return null;
}

/** The chat app's address (NEXT_PUBLIC_CHAT_APP_URL), only if it is a plain https://chat.… address (http only in local tests). */
export function chatAppBase(value = process.env.NEXT_PUBLIC_CHAT_APP_URL): string | null {
  const v = (value ?? "").trim().replace(/\/+$/, "");
  if (/^https:\/\/chat\.[a-z0-9.-]+$/i.test(v)) return v;
  // Local tests only (http, any port): never in a production build.
  return process.env.NODE_ENV !== "production" && /^http:\/\/chat\.[a-z0-9.-]+(:\d+)?$/i.test(v) ? v : null;
}

/** The main site's address, for "Back to flameph.org" (NEXT_PUBLIC_SITE_URL, else https://www.flameph.org). */
export function mainSiteBase(value = process.env.NEXT_PUBLIC_SITE_URL): string {
  const v = (value ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(v) ? v : "https://www.flameph.org";
}

/** Same page on the chat app: /messages/<chat> -> https://chat.flameph.org/c/<chat>. Null when there is no chat address. */
export function chatAppHref(messagesPath: string, base = chatAppBase()): string | null {
  if (!base) return null;
  return base + (chatAppShortPath(messagesPath) ?? "/");
}

/** Same page on flameph.org: /c/<chat> (or /messages/<chat>) on the chat address -> https://www.flameph.org/messages/<chat>. */
export function mainSiteHref(chatPath: string, base = mainSiteBase()): string {
  const inner = chatPath.startsWith("/messages") ? chatPath : chatAppInternalPath(chatPath);
  return base + (inner ?? "/messages");
}

/**
 * The shared sign-in pass (owner's plan): when NEXT_PUBLIC_AUTH_COOKIE_DOMAIN is ".flameph.org" and this page is under
 * it, the sign-in cookie is set for the whole domain, so flameph.org and chat.flameph.org share one sign-in and one
 * log-out. Any other host (previews, localhost) keeps its own cookie, as today.
 */
export function authCookieDomain(host: string | null | undefined, value = process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN): string | undefined {
  const d = (value ?? "").trim().toLowerCase();
  if (!/^\.[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) return undefined;
  const h = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  return h === d.slice(1) || h.endsWith(d) ? d : undefined;
}
