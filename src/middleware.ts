import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { FEED, MEMBER_REWRITES } from "@/lib/member-shell";
import { CHAT_APP_HEADER, authCookieDomain, chatAppInternalPath, isChatHost, isChatPassThrough, mainSiteBase } from "@/lib/chat-app";

/** Set once the sign-in cookie has moved to the shared flameph.org pass (Step 11), so the move happens only once. */
const SHARED_MARK = "flame_ck";
const isAuthCookie = (name: string) => name.startsWith("sb-") && name.includes("-auth-token");

/** Where a signed-in member lands instead of the public home page: the Home feed. */
const MEMBER_HOME = FEED;

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // Step 11: chat.flameph.org is this same site, showing only the chat screens. Every request there carries a header
  // that tells the page to use the chat app's own frame; short addresses (/c/<chat>, /calls ...) show the /messages
  // pages; any other page of the site opens on flameph.org.
  const host = request.headers.get("host");
  const chatHost = isChatHost(host);
  const forward = new Headers(request.headers);
  if (chatHost) forward.set(CHAT_APP_HEADER, "1");
  else forward.delete(CHAT_APP_HEADER);
  const chatPath = request.nextUrl.pathname;
  let chatInner: string | null = null;
  if (chatHost && !isChatPassThrough(chatPath)) {
    chatInner = chatAppInternalPath(chatPath);
    if (!chatInner) return NextResponse.redirect(mainSiteBase() + chatPath + request.nextUrl.search);
  }
  const domain = authCookieDomain(host);
  const secure = request.nextUrl.protocol === "https:";

  let response = NextResponse.next({ request: { headers: forward } });
  if (!url || !key) return chatInner ? NextResponse.rewrite(new URL(chatInner + request.nextUrl.search, request.url), { request: { headers: forward } }) : response;

  // The fork. Visitors (no sign-in cookie) see the public home page exactly as before, with no extra work.
  // "/?view=public" lets members open the public home page too.
  const path = request.nextUrl.pathname;
  // Navigation Phase 9: the anonymous speed and error reports (/api/monitor, two per page view) never use the sign-in,
  // so they skip the sign-in check (it cost one call to the sign-in server per report).
  if (path === "/api/monitor") return response;
  // Workshop Pilot Phase 8: sponsor / ad view and click counts (/api/ads/m) never use the sign-in either.
  if (path === "/api/ads/m") return response;
  // Shared stories (0060): read by the other FLAME PH sites, public and cached, so it never uses the sign-in.
  if (path === "/api/ecosystem/stories") return response;
  // Share and earn offers (0063): read by the other FLAME PH sites, public and cached, so it never uses the sign-in.
  if (path === "/api/ecosystem/share-earn") return response;
  // Shared post link previews: the picture chat apps fetch, public and cached, so it never uses the sign-in.
  if (path === "/api/share-card") return response;
  const isHome = path === "/" && !chatHost;
  const memberTab = chatHost ? undefined : MEMBER_REWRITES[path];
  // "?view=public" also opens the public page of a tab (/fulfillment, /pos, /bizconsult-ai, /academy, /volunteering) for members.
  if (isHome || memberTab) {
    const signedInCookie = request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
    if (!signedInCookie || request.nextUrl.searchParams.get("view") === "public") return response;
  }

  const supabase = createServerClient(url, key, {
    ...(domain ? { cookieOptions: { domain } } : {}),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request: { headers: forward } });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // Refreshes the auth token if needed.
  const { data } = await supabase.auth.getUser();
  // Step 11: move an existing sign-in cookie (made for this address only) to the shared flameph.org pass, once. The
  // same value is set for the whole domain and the old one-address copy is removed, so the member stays signed in.
  const moveToShared: string[] = [];
  if (domain && data.user && !request.cookies.has(SHARED_MARK)) {
    for (const c of request.cookies.getAll()) {
      if (!isAuthCookie(c.name)) continue;
      if (!response.cookies.get(c.name)) response.cookies.set(c.name, c.value, { domain, path: "/", sameSite: "lax", secure, maxAge: 400 * 24 * 3600 });
      moveToShared.push(c.name);
    }
    response.cookies.set(SHARED_MARK, "1", { domain, path: "/", sameSite: "lax", secure, maxAge: 400 * 24 * 3600 });
  }
  const finish = (res: NextResponse) => {
    // Expire the one-address copies (no Domain), after every other cookie is written so nothing overwrites these lines.
    for (const name of moveToShared) res.headers.append("set-cookie", `${name}=; Path=/; Max-Age=0; SameSite=Lax${secure ? "; Secure" : ""}`);
    return res;
  };
  if (chatInner) {
    const to = NextResponse.rewrite(new URL(chatInner + request.nextUrl.search, request.url), { request: { headers: forward } });
    response.cookies.getAll().forEach((c) => to.cookies.set(c));
    to.headers.set("cache-control", "private, no-store");
    return finish(to);
  }
  if (chatHost) return finish(response);
  // Academy videos and captions are for signed-in members only (owner, 29 Dec 2026), also when the file is opened directly.
  if (!data.user && /^\/bootcamp\/.+\.(mp4|vtt)$/i.test(path)) return finish(new NextResponse("Please log in to flameph.org to watch this lesson.", { status: 401, headers: { "cache-control": "private, no-store" } }));
  if (isHome && data.user) {
    const to = NextResponse.redirect(new URL(MEMBER_HOME, request.url));
    response.cookies.getAll().forEach((c) => to.cookies.set(c));
    to.headers.set("cache-control", "private, no-store");
    return finish(to);
  }
  // Signed out on a My account or Admin page: sign in, then come back to that same page (not the My account home).
  if (!data.user && request.method === "GET" && /^\/(account|admin)(\/|$)/.test(path)) {
    const to = new URL("/login", request.url);
    to.searchParams.set("next", path + request.nextUrl.search);
    const res = NextResponse.redirect(to);
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return finish(res);
  }
  // Same address, member version: /fulfillment, /pos and /bizconsult-ai show the member version to signed-in members.
  if (memberTab && data.user) {
    const to = NextResponse.rewrite(new URL(memberTab + request.nextUrl.search, request.url), { request: { headers: forward } });
    response.cookies.getAll().forEach((c) => to.cookies.set(c));
    to.headers.set("cache-control", "private, no-store");
    return finish(to);
  }
  return finish(response);
}

export const config = {
  // Step 11: "/messages" (so the sign-in pass moves to the shared one there too) and every page on the chat address.
  matcher: [{ source: "/((?!_next/static|_next/image).*)", has: [{ type: "header", key: "host", value: "chat\\..*" }] }, "/messages", "/messages/:path*", "/", "/home", "/group-order", "/new-post", "/more", "/workspace", "/fulfillment", "/pos", "/m/:path*", "/welcome", "/members/:path*", "/posts/:path*", "/report", "/friends", "/groups", "/groups/:path*", "/forum", "/forum/:path*", "/account/:path*", "/sso/:path*", "/admin/:path*", "/auth/:path*", "/api/:path*", "/bizconsult-ai", "/academy", "/academy/:path*", "/bootcamp/:path*", "/volunteering", "/business-calculators", "/calculators/:path*", "/login", "/join"],
};
