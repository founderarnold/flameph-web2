import { NextResponse } from "next/server";
import { getSession, isAdminRole } from "@/lib/auth";
import { testVideoService } from "@/lib/call-video-server";

// Admin > Chat launch > "Test video service" (Phase 7 Step 15 piece 2). Admins only. Checks the two Cloudflare video
// settings by opening one empty session. Works with the video and group switches Off. Sends back only a reason word
// and Cloudflare's answer number: never the secret or the session.

const H = { "cache-control": "no-store, private" };

export async function POST() {
  const s = await getSession();
  if (!s.user || !isAdminRole(s.roles)) return NextResponse.json({ ok: false, code: "admins_only" }, { status: 403, headers: H });
  const { why, status } = await testVideoService();
  return NextResponse.json({ ok: why === "ok", code: why, status: status ?? null }, { status: why === "ok" ? 200 : why === "not_set" ? 503 : 502, headers: H });
}
