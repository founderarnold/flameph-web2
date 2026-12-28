// Phase 7 Step 15 piece 2b: one-to-one video calls for paid members (0081 start_video_call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CALL_END_TEXT, CALL_PRIVACY_LABEL, TIME_WARN_SECONDS, VIDEO_CAMERA, timeLeftText } from "../src/lib/calls.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ui = read("src/components/messages/VoiceCall.tsx");
const screen = read("src/components/messages/CallScreen.tsx");
const sql = read("supabase/migrations/0081_video_call_start.sql");

test("the database step: paid rules first, saved as video, visitors can't run it", () => {
  assert.match(sql, /call_permission\(p_conversation, 'video'\)/);
  assert.match(sql, /'video', 'ringing'/);
  assert.match(sql, /revoke all on function public\.start_video_call\(uuid\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.start_video_call\(uuid\) to authenticated;/);
  assert.doesNotMatch(sql, /drop table|delete from|chat_switches/i);
});

test("the camera always starts off and is small (360p)", () => {
  assert.equal(VIDEO_CAMERA.height.ideal, 360);
  assert.ok(VIDEO_CAMERA.frameRate.max <= 24);
  const call = ui.slice(ui.indexOf("const call = async"), ui.indexOf("/** The other person: an incoming call"));
  assert.match(call, /setCameraOn\(false\)/);
  assert.doesNotMatch(call, /VIDEO_CAMERA/);
  // An empty video slot at the start; the picture goes in later without a new handshake.
  assert.match(ui, /addTransceiver\("video", \{ direction: "sendrecv" \}\)/);
  assert.match(ui, /replaceTrack\(t\)/);
  assert.match(ui, /replaceTrack\(null\)/);
});

test("only paid members get the camera icon, and only with the switch on", () => {
  const page = read("src/app/(member)/messages/[id]/page.tsx");
  assert.match(page, /const videoOn = showCall && sw\.on\.video_calls;/);
  assert.match(read("src/components/messages/CallDock.tsx"), /\{videoOn && \(/);
  assert.match(ui, /want === "video" && videoOn \? "video" : "voice"/);
  assert.match(ui, /rpc\(k === "video" \? "start_video_call" : "start_call"/);
});

test("time limit shown and enforced", () => {
  assert.equal(timeLeftText(1500), "25:00 left");
  assert.equal(timeLeftText(59.2), "1:00 left");
  assert.equal(timeLeftText(-3), "0:00 left");
  assert.equal(TIME_WARN_SECONDS, 120);
  assert.match(ui, /if \(left <= 0\) finish\("time_up", null, true\)/);
  assert.ok(CALL_END_TEXT.time_up);
});

test("calls say Encrypted in transit, never end-to-end encrypted", () => {
  assert.equal(CALL_PRIVACY_LABEL, "Encrypted in transit");
  assert.match(screen, /CALL_PRIVACY_LABEL/);
  for (const f of [ui, screen, read("src/components/messages/IncomingCalls.tsx")]) assert.doesNotMatch(f, /end-to-end encrypted(?!")/i);
});

test("the camera is fully stopped when the call ends", () => {
  const rel = ui.slice(ui.indexOf("const release = useCallback"), ui.indexOf("/** Send the \"open our chat\" message"));
  assert.match(rel, /camRef\.current\?\.stop\(\)/);
});
