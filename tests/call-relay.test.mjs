// Phase 7 Step 7: the call helper (Cloudflare TURN relay), its short-lived pass and the monthly cap.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RELAY_ENV, RELAY_PASS_SECONDS, RELAY_STATE_TEXT, capLine, capWarning, cleanIceServers, passUsername, stepsPassed, wentThroughHelper } from "../src/lib/call-relay.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("only well-formed STUN/TURN entries are kept; TURN needs its pass", () => {
  const cf = { iceServers: [
    { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] },
    { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp", "javascript:alert(1)"], username: "u1", credential: "c1" },
    { urls: "turn:x.example:3478" },
    "junk",
  ] };
  const out = cleanIceServers(cf);
  assert.equal(out.length, 2);
  assert.deepEqual(out[1].urls, ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"]);
  assert.equal(passUsername(out), "u1");
  assert.deepEqual(cleanIceServers(null), []);
});

test("the chosen route is read by its type only", () => {
  const relay = new Map([
    ["T", { id: "T", type: "transport", selectedCandidatePairId: "P" }],
    ["P", { id: "P", type: "candidate-pair", localCandidateId: "L", remoteCandidateId: "R", state: "succeeded" }],
    ["L", { id: "L", type: "local-candidate", candidateType: "relay" }],
    ["R", { id: "R", type: "remote-candidate", candidateType: "srflx" }],
  ]);
  assert.equal(wentThroughHelper(relay), true);
  const direct = new Map([...relay]); direct.set("L", { id: "L", type: "local-candidate", candidateType: "host" });
  assert.equal(wentThroughHelper(direct), false);
  // Safari-style: no transport, a nominated succeeded pair.
  assert.equal(wentThroughHelper([{ id: "P", type: "candidate-pair", nominated: true, state: "succeeded", localCandidateId: "L", remoteCandidateId: "R" },
    { id: "L", candidateType: "prflx" }, { id: "R", candidateType: "relay" }]), true);
  assert.equal(wentThroughHelper([]), null);
});

test("cap words in pesos", () => {
  assert.equal(capLine(12.4, 500), "₱12.40 of ₱500.00 (2%)");
  assert.equal(capLine(600, 500), "₱600.00 of ₱500.00 (100%)");
  assert.match(capWarning(50, "x").title, /50% of this month's cap/);
  assert.match(capWarning(100, "x").body, /Text chat and phone-to-phone calls keep working/);
});

test("the key stays on the server; phones get a short-lived pass", () => {
  assert.deepEqual(RELAY_ENV, { keyId: "CLOUDFLARE_TURN_KEY_ID", token: "CLOUDFLARE_TURN_KEY_API_TOKEN" });
  assert.ok(RELAY_PASS_SECONDS <= 2 * 3600);
  const server = read("src/lib/call-relay-server.ts");
  assert.match(server, /^import "server-only";/);
  assert.match(server, /rtc\.live\.cloudflare\.com\/v1\/turn\/keys/);
  assert.match(server, /process\.env\.NODE_ENV !== "production" && process\.env\.CALL_RELAY_TEST_API/);
  assert.doesNotMatch(server, /console\.\w+\([^)]*(token|credential|iceServers|username)/i, "never log the key or a pass");
  for (const f of ["src/components/messages/VoiceCall.tsx", "src/components/admin/RelayTest.tsx", "src/lib/call-relay.ts"]) {
    assert.doesNotMatch(read(f), /process\.env\.CLOUDFLARE/, `${f} must not read the key`);
  }
});

test("a pass only for a signed-in party of a fresh, allowed call, under the cap, with the switch on", () => {
  const r = read("src/app/api/calls/relay-pass/route.ts");
  assert.match(r, /signed_out/);
  assert.match(r, /c\.caller_id !== auth\.user\.id && c\.callee_id !== auth\.user\.id/);
  assert.match(r, /!sw\.on\.voice_calls \|\| !sw\.on\.call_relay/);
  assert.match(r, /call_permission/);
  assert.match(r, /call_relay_state/);
  assert.match(r, /cap_reached/);
  assert.match(r, /no-store/);
  assert.doesNotMatch(r, /createAdminClient/, "the pass route reads the call with the member's own sign-in");
  const t = read("src/app/api/admin/call-relay-test/route.ts");
  assert.match(t, /isAdminRole/);
  assert.match(t, /fetchRelayPassWhy\(300\)/);
});

test("phones try direct first and record the way as a word", () => {
  const v = read("src/components/messages/VoiceCall.tsx");
  assert.match(v, /iceTransportPolicy: pass\?\.forceRelay \? "relay" : "all"/);
  assert.match(v, /\[\.\.\.DIRECT_ICE_SERVERS, \.\.\.\(pass\?\.iceServers \?\? \[\]\)\]/);
  assert.match(v, /set_call_route", \{ p_call: id, p_route: "relay" \}/);
  assert.match(v, /if \(!relayOn\) return;/);
  assert.match(v, /revokePass/);
  assert.match(read("src/app/(member)/messages/[id]/page.tsx"), /relayOn=\{sw\.on\.call_relay\}/);
});

test("the switch stays Off by default, and the admin screen shows the cap and the test", () => {
  assert.match(read("src/lib/chat-switches.ts"), /call_relay: "off"/);
  const a = read("src/app/admin/chat-launch/page.tsx");
  assert.match(a, /<RelayTest \/>/);
  assert.match(a, /saveRelayCap/);
  assert.doesNotMatch(a, /process\.env\.CLOUDFLARE/);
});

test("0077 only adds things and keeps row level security on", () => {
  const m = read("supabase/migrations/0077_call_relay.sql");
  assert.doesNotMatch(m.replace(/^--.*$/gm, ""), /\b(drop table|drop column|rename|truncate|delete from)\b/i);
  assert.match(m, /alter table public\.call_relay_months enable row level security/);
  assert.match(m, /'cap_php', 500/);
  assert.ok(read("supabase/rollback/0077_call_relay_undo.sql").includes("backup_0077_undo"));
});

test("the admin test says why Cloudflare said no, without secrets; the older answer shape also works", () => {
  const s = read("src/lib/call-relay-server.ts");
  assert.match(s, /res\.status === 401 \|\| res\.status === 403 \? "wrong_key_or_secret"/);
  assert.match(s, /replace\(\/\^Bearer\\s\+\/i, ""\)/);
  const r = read("src/components/admin/RelayTest.tsx");
  for (const k of ["wrong_key_or_secret", "wrong_key_id", "no_answer"]) assert.match(r, new RegExp(`${k}:`));
  const one = cleanIceServers({ iceServers: { urls: ["stun:stun.cloudflare.com:3478", "turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" } });
  assert.equal(one.length, 1);
  assert.equal(passUsername(one), "u");
});

test("Step 8: warnings at 50, 75 and 90%, the cap, and play safe when numbers are missing", () => {
  assert.deepEqual(stepsPassed(10, "ok"), []);
  assert.deepEqual(stepsPassed(76, "near"), [50, 75]);
  assert.deepEqual(stepsPassed(100, "reached"), [50, 75, 90, 100]);
  assert.match(RELAY_STATE_TEXT.unknown, /paused to be safe/);
  const r = read("src/app/api/calls/relay-pass/route.ts");
  assert.match(r, /state !== "ok" && state !== "near"/, "anything else (reached, unknown) gives no pass");
  const srv = read("src/lib/call-relay-server.ts");
  assert.match(srv, /mark_relay_warning/);
  assert.match(read("src/app/api/cron/call-spend/route.ts"), /CRON_SECRET/);
  assert.match(read("vercel.json"), /"\/api\/cron\/call-spend"/);
});

test("Step 8: only admins change the cap, and every change says who and why", () => {
  const a = read("src/app/admin/chat-launch/actions.ts");
  const fn = a.slice(a.indexOf("export async function saveRelayCap"));
  assert.match(fn, /adminContext\(\["super_admin", "admin"\]\)/);
  assert.match(fn, /why\.length < 5/);
  assert.match(fn, /ctx\.audit\("call_relay_cap", "settings", "call_relay_cap", \{ before: before\.value, after: value, why \}\)/);
  const page = read("src/app/admin/chat-launch/page.tsx");
  assert.match(page, /name="why" required minLength=\{5\}/);
  assert.match(page, /data-cap-log/);
  assert.match(page, /<SpendMeter /);
});

test("0078 only adds things and keeps row level security on", () => {
  const m = read("supabase/migrations/0078_call_spend.sql").replace(/^--.*$/gm, "");
  assert.doesNotMatch(m, /\b(drop table|drop column|rename|truncate|delete from)\b/i);
  assert.match(m, /add column if not exists warned_steps/);
  assert.match(m, /grant execute on function public\.mark_relay_warning\(text\) to service_role;/);
  assert.match(read("supabase/rollback/0078_call_spend_undo.sql"), /backup_0078_undo/);
});
