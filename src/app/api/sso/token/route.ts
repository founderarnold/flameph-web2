import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { consumeSiteCall, tokenHash, verifySiteCall } from "@/lib/sso";

export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > 16_384) return NextResponse.json({ error: "request_too_large" }, { status: 413 });
  const body = await req.json().catch(() => null) as { client?: unknown; token?: unknown } | null;
  const client = typeof body?.client === "string" ? body.client : "";
  const claims = typeof body?.token === "string" ? verifySiteCall(client, "sso-token", body.token) : null;
  const code = typeof claims?.code === "string" ? claims.code : "";
  const admin = createAdminClient();
  if (!claims || !code || !admin || !(await consumeSiteCall(admin, claims))) return NextResponse.json({ error: "invalid_request" }, { status: 401 });
  const consumed = await admin.rpc("consume_ecosystem_sso_code", {
    target_hash: tokenHash(code),
    target_client: client,
  }) as unknown as {
    data: Array<{ user_id: string; subject: string; nonce: string; session_started_at: string }> | null;
    error: { message: string } | null;
  };
  const record = consumed.data?.[0];
  if (consumed.error || !record) return NextResponse.json({ error: "invalid_code" }, { status: 401 });
  const user = await admin.auth.admin.getUserById(record.user_id);
  if (user.error || !user.data.user?.email || !user.data.user.email_confirmed_at) return NextResponse.json({ error: "identity_unavailable" }, { status: 409 });
  return NextResponse.json({
    sub: record.subject, email: user.data.user.email.toLowerCase(),
    name: (user.data.user.user_metadata?.full_name as string | undefined) ?? null,
    nonce: record.nonce, since: Math.floor(new Date(record.session_started_at).getTime() / 1000),
    iat: Math.floor(Date.now() / 1000),
  }, { headers: { "Cache-Control": "no-store" } });
}

export const dynamic = "force-dynamic";
