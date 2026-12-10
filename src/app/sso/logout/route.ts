import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/server";
import { allowedReturn, consumeSiteCall, verifySiteCall } from "@/lib/sso";

/** Another FLAME PH site logged the visitor out, so log them out here too.  GET /sso/logout?client=…&return=… */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const client = sp.get("client") ?? "";
  const back = allowedReturn(client, sp.get("return"));
  const claims = verifySiteCall(client, "logout", sp.get("t") ?? "");
  const admin = createAdminClient();
  if (!back || !claims || !admin || !(await consumeSiteCall(admin, claims))) return NextResponse.redirect(new URL("/", req.url));
  const supabase = await createClient();
  await supabase?.auth.signOut();
  return NextResponse.redirect(back ?? new URL("/", req.url), { headers: { "Cache-Control": "no-store" } });
}
