import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createAdminClient } from "@/lib/supabase/server";
import { recordSignout } from "@/lib/ecosystem-sso";
import { SUPABASE_ANON_KEY, SUPABASE_URL, hasSupabase } from "@/lib/env";
import { authCookieDomain } from "@/lib/chat-app";

const safeDecode = (v: string) => { try { return decodeURIComponent(v); } catch { return v; } };
const isAuthCookie = (n: string) => n.startsWith("sb-") && n.includes("-auth-token");

/**
 * Log out here, on every device, and on the other FLAME PH sites (they end the session at their next 5-minute check).
 * Step 11: flameph.org and chat.flameph.org share one sign-in pass, so logging out on either removes it for both:
 * the shared copy (Domain=.flameph.org) and any old copy made for this one address. The cookies are written here
 * directly, so nothing else can put a half-removed cookie back.
 */
export async function POST(req: Request) {
  const jar = (req.headers.get("cookie") ?? "").split(/;\s*/).filter(Boolean).map((c) => {
    const i = c.indexOf("=");
    return { name: i < 0 ? c : c.slice(0, i), value: i < 0 ? "" : safeDecode(c.slice(i + 1)) };
  });
  const domain = authCookieDomain(req.headers.get("host"));
  if (hasSupabase) {
    const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      ...(domain ? { cookieOptions: { domain } } : {}),
      cookies: { getAll: () => jar, setAll: () => { /* written below */ } },
    });
    const user = (await supabase.auth.getUser()).data.user;
    const admin = createAdminClient();
    if (user && admin) await recordSignout(admin, user.id);
    await supabase.auth.signOut({ scope: "global" });
  }
  const res = NextResponse.redirect(new URL("/", req.url), { status: 303 });
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  for (const name of new Set(jar.map((c) => c.name).filter(isAuthCookie))) {
    res.headers.append("set-cookie", `${name}=; Path=/; Max-Age=0; SameSite=Lax${secure}`);
    if (domain) res.headers.append("set-cookie", `${name}=; Path=/; Domain=${domain}; Max-Age=0; SameSite=Lax${secure}`);
  }
  return res;
}
