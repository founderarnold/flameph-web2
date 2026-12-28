// FLAME PH Chat Phase 7, Step 5 (0076): the one-to-one voice call. The database steps are tested on a local copy
// (supabase/tests/0076-database-tests.sql, never on the live database); a real call between two browsers was run by
// hand (see the Owner's Report). These check the wiring, the words and the safety rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CALL_END_TEXT, CALL_MEDIA, CALL_PHASE_TEXT, DIRECT_ICE_SERVERS, RING_SECONDS, callClock, callErrorText, micErrorEnd, showCallButton,
} from "../src/lib/calls.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sql = read("supabase/migrations/0076_call_steps.sql");
const undo = read("supabase/rollback/0076_call_steps_undo.sql");
const ui = read("src/components/messages/VoiceCall.tsx");
const page = read("src/app/(member)/messages/[id]/page.tsx");

test("a call starts with the microphone only: the camera is asked for only when Camera is tapped in a video call", () => {
  assert.equal(CALL_MEDIA.video, false);
  assert.ok(CALL_MEDIA.audio);
  assert.doesNotMatch(ui, /video:\s*true|getDisplayMedia/);
  // Step 15: the camera may be used on our own pages only, and only by the Camera button of a video call.
  assert.match(read("next.config.ts"), /camera=\(self\)/);
  const asks = [...ui.matchAll(/getUserMedia\(\{ video: VIDEO_CAMERA/g)].length;
  assert.equal(asks, 1);
  const cam = ui.slice(ui.indexOf("const toggleCamera = async"), ui.indexOf("const toggleMute"));
  assert.match(cam, /kindRef\.current !== "video"/);
});

test("the microphone is asked for only on Call or Answer, and always fully stopped", () => {
  const asks = [...ui.matchAll(/getUserMedia\(CALL_MEDIA\)/g)].length;
  assert.equal(asks, 2);
  const call = ui.slice(ui.indexOf("const call = async"), ui.indexOf("/** The other person: an incoming call"));
  const answer = ui.slice(ui.indexOf("const answer = async"), ui.indexOf("const hangUp"));
  assert.match(call, /getUserMedia/);
  assert.match(answer, /getUserMedia/);
  const release = ui.slice(ui.indexOf("const release = useCallback"), ui.indexOf("/** End the call on this screen"));
  assert.match(release, /getTracks\(\)\.forEach\(\(t\) => t\.stop\(\)\)/);
  assert.match(release, /\.close\(\)/);
  assert.match(release, /srcObject = null/);
  assert.match(ui, /addEventListener\("pagehide"/);
});

test("direct only for now: no relay (TURN) server before Step 7", () => {
  for (const s of DIRECT_ICE_SERVERS) for (const u of [s.urls].flat()) assert.match(u, /^stun:/);
  assert.doesNotMatch(ui, /turn:|turns:/);
});

test("no promise of encryption or of ringing like a phone", () => {
  for (const t of [...Object.values(CALL_END_TEXT), ...Object.values(CALL_PHASE_TEXT), ui]) {
    assert.doesNotMatch(String(t), /end-to-end|encrypted/i);
  }
});

test("words for each moment and each ending", () => {
  assert.equal(callClock(7), "0:07");
  assert.equal(callClock(245), "4:05");
  assert.equal(callClock(3729), "1:02:09");
  assert.equal(callErrorText("feature_paused"), "Calls aren't available yet.");
  assert.equal(callErrorText("call_blocked"), "You can't call this person.");
  assert.equal(callErrorText("call_you_are_on_a_call"), "You are already on a call.");
  assert.equal(callErrorText("something odd"), CALL_END_TEXT.failed);
  assert.equal(micErrorEnd({ name: "NotAllowedError" }), "mic_denied");
  assert.equal(micErrorEnd({ name: "NotFoundError" }), "no_mic");
  assert.ok(RING_SECONDS < 90, "the screen gives up before the database closes a ringing call");
});

test("the phone icon shows only while calls are on for this person, in a one-to-one chat", () => {
  assert.equal(showCallButton("ok"), true);
  assert.equal(showCallButton("not_accepted"), true);   // tapping explains why
  assert.equal(showCallButton("not_in_pilot"), true);   // pilot member, other person not in the test: tapping explains
  for (const a of ["calls_off", "not_in_chat", "blocked", "not_signed_in", null, undefined, "x"]) assert.equal(showCallButton(a), false, String(a));
  assert.match(page, /sw\.on\.voice_calls && !blocked/);
  assert.match(page, /<CallSlotButton /); // Step 11: the call box lives in the site frame (CallDock)
  assert.doesNotMatch(read("src/app/(member)/messages/g/[id]/page.tsx"), /VoiceCall/);
});

test("database: additive, locked, members act only through checked steps", () => {
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.doesNotMatch(code, /drop table|drop column|alter table public\.calls|rename/i);
  assert.match(sql, /alter table public\.call_signals enable row level security/);
  assert.match(sql, /revoke all on public\.call_signals from public, anon, authenticated, service_role/);
  assert.match(sql, /grant select on public\.call_signals to authenticated/);
  for (const f of ["start_call(uuid)", "send_call_signal(uuid, text, jsonb)", "answer_call(uuid)", "end_call(uuid, text)"]) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${f.replace(/[()]/g, "\\$&")} from public, anon;`), f);
    assert.match(sql, new RegExp(`grant execute on function public\\.${f.replace(/[()]/g, "\\$&")} to authenticated;`), f);
  }
  assert.match(sql, /revoke all on function public\.close_stale_calls\(uuid\[\]\) from public, anon, authenticated;/);
  // Every step checks the 0075 rules.
  assert.match(sql, /why := public\.call_permission\(p_conversation, 'voice'\)/);
  assert.match(sql, /why := public\.call_permission\(k\.conversation_id, k\.kind\)/);
  // Handshake notes are emptied when a call ends.
  assert.match(sql, /update public\.call_signals set payload = null where call_id = p_call/);
});

test("undo file backs up, then removes only what 0076 added", () => {
  assert.match(undo, /create table backup_0076_undo\.call_signals as select \* from public\.call_signals/);
  for (const f of ["end_call", "answer_call", "send_call_signal", "start_call", "close_stale_calls", "is_call_party"]) assert.match(undo, new RegExp(`drop function if exists public\\.${f}`));
  assert.doesNotMatch(undo, /drop table if exists public\.calls\b|delete from/);
});

test("a second Call button next to Send: same rules, one call box, thumb size", () => {
  const room = read("src/components/messages/ChatRoom.tsx");
  // Shown only where the top phone icon shows, and uses the chat word for "Call" (en/fil/ceb).
  assert.match(page, /callButton=\{showCall \? <CallNearSend [^>]*label=\{t\("chat\.call"\)\}/);
  assert.match(room, /props\.callButton && /);
  // It doesn't start its own call: it asks the one call box on the page (no second microphone, no double ringing).
  const near = ui.slice(ui.indexOf("export function CallNearSend"));
  assert.match(near, /dispatchEvent\(new CustomEvent/);
  assert.doesNotMatch(near, /getUserMedia|rpc\(/);
  assert.match(ui, /addEventListener\(START_CALL_EVENT/);
  assert.match(ui, /detail\?\.conversationId !== conversationId\) return/);
  // At least 48 pixels tall, with a word on it, and the "why not" note shows next to the button that was tapped.
  assert.match(near, /min-h-12/);
  assert.match(ui, /data-call-note="bottom"/);
});

test("ring sound, buzz and background alert: made on the phone, nothing private on the lock screen", () => {
  const snd = read("src/lib/call-sound.ts");
  // FLAME PH's own ring files, played on the phone (iPhones mute Web Audio on silent); nothing is sent anywhere.
  assert.doesNotMatch(snd, /fetch\(/);
  assert.match(snd, /\/sounds\/flame-ring\.mp3/);
  assert.ok(readFileSync(new URL("../public/sounds/flame-ring.mp3", import.meta.url)).length > 1000);
  assert.match(snd, /"touchend", "click"/);
  // The lock-screen alert says only "Incoming call on FLAME PH": no name, no message.
  assert.match(snd, /const title = CALL_ALERT_TEXT\.ring\.title;/);
  assert.match(snd, /body: CALL_ALERT_TEXT\.ring\.body/);
  assert.doesNotMatch(snd.slice(snd.indexOf("export function showCallAlert")), /otherName|name\}/);
  // Only when the member already allowed alerts; we never ask for it here.
  assert.match(snd, /Notification\.permission !== "granted"/);
  assert.doesNotMatch(snd, /requestPermission/);
  // The incoming ring and buzz run only while the call screen says "incoming"; the caller hears a tone on "ringing".
  assert.match(ui, /if \(phase === "ringing"\) return startRing\("ringback"\);/);
  assert.match(ui, /if \(phase !== "incoming"\) return;\s*const stop = startRing\("incoming"\);/);
  // No promise that it rings like a phone call.
  assert.doesNotMatch(snd + ui, /always ring|like a (normal|real) phone/i);
});
