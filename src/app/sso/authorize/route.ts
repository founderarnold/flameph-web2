import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { CLIENTS, HUB, allowedReturn, createAuthorizationCode, signToken, ssoEnabled } from "@/lib/sso";

/**
 * Another FLAME PH site asks who this visitor is.
 *   GET /sso/authorize?client=marketplaceph&return=<url on that site>[&silent=1]
 * Signed in here: back to the site's /auth/flame with a token. Not signed in: silent requests go straight back
 * with error=login_required; otherwise the visitor logs in here first and then continues.
 */
/**
 * Password sign-ups skip the confirmation email, so their email isn't proven until they sign in once with an email
 * code, a link or Google. Only proven emails are shared with other FLAME PH sites.
 */
async function emailProven(supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>, app: Record<string, unknown>) {
  if (!app?.email_unverified) return true;
  const { data } = await supabase.auth.getClaims();
  const amr = (data?.claims?.amr ?? []) as { method?: string }[];
  return amr.some((a) => a.method && a.method !== "password");
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const client = sp.get("client") ?? "";
  const back = allowedReturn(client, sp.get("return"));
  if (!ssoEnabled(client) || !back) return new NextResponse("Unknown site", { status: 400 });
  const state = sp.get("state") ?? "";
  const nonce = sp.get("nonce") ?? "";
  const v2 = ["marketplaceph", "negosyodepot"].includes(client);
  if (v2 && (!/^[A-Za-z0-9_-]{24,200}$/.test(state) || !/^[A-Za-z0-9_-]{24,200}$/.test(nonce)))
    return new NextResponse("Invalid browser binding", { status: 400 });

  const callback = new URL(CLIENTS[client].callback);
  callback.searchParams.set("next", back);
  if (v2) callback.searchParams.set("state", state);
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  if (user?.email && user.email_confirmed_at && (await emailProven(supabase!, user.app_metadata))) {
    if (v2) {
      const admin = createAdminClient();
      const code = admin ? await createAuthorizationCode(admin, user.id, client, back, nonce) : null;
      if (!code) callback.searchParams.set("error", "sso_unavailable");
      else callback.searchParams.set("code", code);
    } else callback.searchParams.set("token", signToken({ iss: HUB, aud: client, email: user.email, name: (user.user_metadata?.full_name as string) || undefined }));
  } else if (sp.get("silent") === "1") {
    callback.searchParams.set("error", "login_required");
  } else {
    const self = `/sso/authorize?client=${encodeURIComponent(client)}&return=${encodeURIComponent(back)}${v2 ? `&state=${encodeURIComponent(state)}&nonce=${encodeURIComponent(nonce)}` : ""}`;
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(self)}`, req.url));
  }
  return NextResponse.redirect(callback, { headers: { "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });
}
