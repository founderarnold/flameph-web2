"use client";
// Admin > Chat launch > "Test the call helper" (Phase 7 Step 7).
// One tap: this page gets a 5-minute helper pass from our server and connects two test connections INSIDE this browser,
// forced through the Cloudflare call helper (no microphone, no other person, no chat). It sends 10 tiny test notes
// back and forth and shows what it measured. This proves the two settings are right and the helper works, before the
// "Call helper" switch is turned on. The test uses a few kilobytes (well under ₱0.01).
import { useState } from "react";
import { wentThroughHelper } from "@/lib/call-relay";

type Result =
  | { ok: true; helper: boolean; connectMs: number; roundTripMs: number; notes: number }
  | { ok: false; why: string };

const WHY: Record<string, string> = {
  not_set: "The two Cloudflare settings are not on the website yet (CLOUDFLARE_TURN_KEY_ID and CLOUDFLARE_TURN_KEY_API_TOKEN in Vercel > flameph-web2 > Settings > Environment Variables, then Redeploy).",
  helper_unavailable: "Cloudflare refused the pass or did not answer. Check the two settings are copied exactly, then Redeploy.",
  wrong_key_or_secret: "Cloudflare said the secret does not match (answer 401/403). In Vercel, re-copy CLOUDFLARE_TURN_KEY_API_TOKEN: it must be the TURN key's own secret, shown once when the TURN key was made (Cloudflare > Realtime > TURN Server). It is not your Cloudflare account API token and not an SFU App token. Then Redeploy.",
  wrong_key_id: "Cloudflare does not know that key (answer 404). In Vercel, re-copy CLOUDFLARE_TURN_KEY_ID: the 32-letter ID of the TURN key (Cloudflare > Realtime > TURN Server), not your account ID or an SFU App ID. Then Redeploy.",
  refused: "Cloudflare said no for another reason. Check the TURN key is still active in Cloudflare > Realtime > TURN Server.",
  no_answer: "Cloudflare did not answer within 4 seconds. Please try again in a minute.",
  odd_answer: "Cloudflare answered, but not with a usable pass. Please send this message to the developer.",
  cap_reached: "This month's cap is reached, so the helper is paused until next month.",
  admins_only: "Only the founder and admins can run this test.",
  no_connect: "The pass worked, but the two test connections could not connect through the helper within 15 seconds. Try again on another network (some office Wi-Fi blocks it).",
  no_support: "This browser can't run calls. Try Chrome or Safari.",
};

async function post(body: object) {
  const res = await fetch("/api/admin/call-relay-test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  return (await res.json().catch(() => ({ ok: false, code: "helper_unavailable" }))) as { ok: boolean; code?: string; status?: number | null; iceServers?: RTCIceServer[]; username?: string | null };
}

async function runTest(): Promise<Result> {
  if (typeof RTCPeerConnection === "undefined") return { ok: false, why: WHY.no_support };
  const pass = await post({});
  if (!pass.ok || !pass.iceServers) return { ok: false, why: `${WHY[pass.code ?? ""] ?? WHY.helper_unavailable}${pass.status ? ` (Cloudflare answer: ${pass.status})` : ""}` };
  const cfg: RTCConfiguration = { iceServers: pass.iceServers, iceTransportPolicy: "relay" };
  const a = new RTCPeerConnection(cfg);
  const b = new RTCPeerConnection(cfg);
  const started = performance.now();
  try {
    a.onicecandidate = (e) => { if (e.candidate) void b.addIceCandidate(e.candidate).catch(() => {}); };
    b.onicecandidate = (e) => { if (e.candidate) void a.addIceCandidate(e.candidate).catch(() => {}); };
    const ch = a.createDataChannel("test");
    const echo = new Promise<RTCDataChannel>((res) => { b.ondatachannel = (e) => { e.channel.onmessage = (m) => e.channel.send(m.data); res(e.channel); }; });
    await a.setLocalDescription(await a.createOffer());
    await b.setRemoteDescription(a.localDescription as RTCSessionDescriptionInit);
    await b.setLocalDescription(await b.createAnswer());
    await a.setRemoteDescription(b.localDescription as RTCSessionDescriptionInit);
    const open = await Promise.race([
      new Promise<boolean>((res) => { ch.onopen = () => res(true); }),
      new Promise<boolean>((res) => setTimeout(() => res(false), 15000)),
    ]);
    if (!open) return { ok: false, why: WHY.no_connect };
    await echo;
    const connectMs = Math.round(performance.now() - started);
    const times: number[] = [];
    for (let i = 0; i < 10; i++) {
      const t = performance.now();
      const back = await Promise.race([
        new Promise<boolean>((res) => { ch.onmessage = () => res(true); ch.send(`note ${i}`); }),
        new Promise<boolean>((res) => setTimeout(() => res(false), 3000)),
      ]);
      if (back) times.push(performance.now() - t);
    }
    const helper = wentThroughHelper(await a.getStats()) === true;
    const roundTripMs = times.length ? Math.round(times.reduce((x, y) => x + y, 0) / times.length) : 0;
    return { ok: true, helper, connectMs, roundTripMs, notes: times.length };
  } finally {
    a.close(); b.close();
    if (pass.username) void post({ done: true, username: pass.username });
  }
}

export function RelayTest() {
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Result | null>(null);
  return (
    <div className="space-y-2" data-relay-test>
      <button type="button" className="btn btn-outline min-h-12 w-full sm:w-auto" disabled={busy}
        onClick={async () => { setBusy(true); setR(null); try { setR(await runTest()); } catch { setR({ ok: false, why: WHY.no_connect }); } setBusy(false); }}>
        {busy ? "Testing… (up to 20 seconds)" : "Test the call helper"}
      </button>
      {r && (
        <div role="status" data-relay-result={r.ok && r.helper ? "pass" : "fail"}
          className={`rounded-lg border p-3 text-sm ${r.ok && r.helper ? "border-green-600 bg-green-50 text-green-900" : "border-amber-500 bg-amber-50 text-amber-900"}`}>
          {r.ok ? (
            r.helper ? (
              <p>✅ <strong>Passed.</strong> Connected through the Cloudflare call helper in {(r.connectMs / 1000).toFixed(1)} seconds. {r.notes} of 10 test notes came back, {r.roundTripMs} ms each way and back on average (measured just now, on this device and network).</p>
            ) : (
              <p>⚠️ Connected, but not through the helper. Please try again.</p>
            )
          ) : <p>⚠️ <strong>Not passed.</strong> {r.why}</p>}
        </div>
      )}
    </div>
  );
}
