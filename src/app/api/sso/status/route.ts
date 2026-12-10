import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { consumeSiteCall, verifySiteCall } from "@/lib/sso";

export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > 16_384) return NextResponse.json({ error: "request_too_large" }, { status: 413 });
  const body = await req.json().catch(() => null) as { client?: unknown; token?: unknown } | null;
  const client = typeof body?.client === "string" ? body.client : "";
  const claims = typeof body?.token === "string" ? verifySiteCall(client, "sso-status", body.token) : null;
  const sub = typeof claims?.sub === "string" ? claims.sub : "";
  const admin = createAdminClient();
  if (!claims || !/^[0-9a-f-]{36}$/i.test(sub) || !admin || !(await consumeSiteCall(admin, claims))) return NextResponse.json({ error: "invalid_request" }, { status: 401 });
  const identity = await admin.from("ecosystem_sso_subjects").select("revoked_at,session_started_at").eq("subject", sub).maybeSingle();
  const since = Number(claims.since);
  const active = !identity.error && !!identity.data && !identity.data.revoked_at && Number.isFinite(since) && new Date(identity.data.session_started_at).getTime() <= since * 1000 + 1000;
  return NextResponse.json({ active }, { headers: { "Cache-Control": "no-store" } });
}

export const dynamic = "force-dynamic";
