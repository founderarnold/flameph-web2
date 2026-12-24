import { NextResponse } from "next/server";
import { getSession, isAdminRole } from "@/lib/auth";
import { passUsername } from "@/lib/call-relay";
import { fetchRelayPassWhy, relayConfigured, relayNumbers, revokeRelayPass } from "@/lib/call-relay-server";

// Admin > Chat launch > "Test the call helper". Admins only. Gives a 5-minute helper pass for a test inside the admin's
// own page (two test connections in one browser, forced through the helper, no microphone, a few small test notes).
// Works with the "Call helper" switch Off, so the owner can check the setting before turning anything on. Respects the
// cap. POST {} -> a pass; POST { done, username } -> cancels it.

const H = { "cache-control": "no-store, private" };

export async function POST(req: Request) {
  const s = await getSession();
  if (!s.user || !isAdminRole(s.roles)) return NextResponse.json({ ok: false, code: "admins_only" }, { status: 403, headers: H });
  const b = (await req.json().catch(() => ({}))) as { done?: unknown; username?: unknown };
  if (b.done === true && typeof b.username === "string") {
    return NextResponse.json({ ok: true, revoked: await revokeRelayPass(b.username) }, { headers: H });
  }
  if (!relayConfigured()) return NextResponse.json({ ok: false, code: "not_set" }, { status: 503, headers: H });
  const n = await relayNumbers();
  if (n?.state === "reached") return NextResponse.json({ ok: false, code: "cap_reached" }, { status: 503, headers: H });
  const { servers: iceServers, why, status } = await fetchRelayPassWhy(300);
  // The reason and Cloudflare's answer number help the owner fix the settings. Nothing secret is sent back.
  if (!iceServers) return NextResponse.json({ ok: false, code: why === "ok" ? "helper_unavailable" : why, status: status ?? null }, { status: 502, headers: H });
  return NextResponse.json({ ok: true, iceServers, username: passUsername(iceServers) }, { headers: H });
}
