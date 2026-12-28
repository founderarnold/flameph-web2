// Calls not connecting (owner, 25 Dec 2026). Live call records showed: End did nothing while the browser asked for the
// microphone; fast answers failed before the caller's first note arrived; the call helper pass gave up after 2.5 s.
// A two-browser test on a local copy covers the real calls (see the Owner's Report); these check the wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CALL_END_TEXT, CONNECT_SECONDS, GATHER_MS, GATHER_WITH_HELPER_MS, MIC_WAIT_HINT, OFFER_WAIT_SECONDS } from "../src/lib/calls.ts";
import { RELAY_PASS_WAIT_MS } from "../src/lib/call-relay.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ui = read("src/components/messages/VoiceCall.tsx");
const route = read("src/app/api/calls/relay-pass/route.ts");
const part = (from, to) => ui.slice(ui.indexOf(from), ui.indexOf(to));

test("End works while the browser is still asking for the microphone, and a late Allow is switched off", () => {
  const hang = part("const hangUp = () =>", "const toggleMute");
  assert.match(hang, /p === "checking" \|\| p === "mic"/);
  assert.match(hang, /cancelRef\.current = true/);
  const call = part("const call = async", "/** The other person: an incoming call");
  assert.match(call, /cancelRef\.current = false/);
  assert.match(call, /if \(cancelRef\.current\) \{ stream\.getTracks\(\)\.forEach\(\(t\) => t\.stop\(\)\)/);
  // The stop check comes before start_call, so no call is made and nobody rings.
  // (Step 15: video calls start with start_video_call through the same line.)
  assert.ok(call.indexOf('"start_call"') > 0);
  assert.ok(call.indexOf("if (cancelRef.current)") < call.indexOf('"start_call"'));
  assert.match(MIC_WAIT_HINT, /Allow/);
  assert.match(ui, /setHint\(MIC_WAIT_HINT\)/);
});

test("a fast Answer waits long enough for the caller's first note", () => {
  assert.ok(OFFER_WAIT_SECONDS >= 15);
  assert.ok(CONNECT_SECONDS > OFFER_WAIT_SECONDS);
  const answer = part("const answer = async", "const hangUp");
  assert.match(answer, /OFFER_WAIT_SECONDS \* 2/);
});

test("the call helper pass: asked while it rings, waited for long enough, checked in one trip", () => {
  assert.ok(RELAY_PASS_WAIT_MS >= 8000);
  const ring = part("const ring = useCallback", "const answer = async");
  assert.match(ring, /passingRef\.current = getPassRef\.current\(row\.id\)/);
  assert.match(part("const answer = async", "const hangUp"), /passingRef\.current \?\? getPass\(id\)/);
  assert.match(route, /Promise\.all\(\[\s*myChatSwitches/);
  // Every check still has to say yes before a pass is given.
  for (const c of ['no("off", 503)', 'no("not_allowed", 403)', 'no("not_active", 409)', "cap_reached"]) assert.ok(route.includes(c), c);
  assert.ok(route.indexOf('no("not_allowed"') < route.indexOf("fetchRelayPass(RELAY_PASS_SECONDS)"));
  assert.ok(GATHER_WITH_HELPER_MS > GATHER_MS);
  assert.match(ui, /gathered\(pc, passRef\.current \? GATHER_WITH_HELPER_MS : GATHER_MS\)/);
});

test("when the two phones can't reach each other, the screen says so plainly", () => {
  assert.match(CALL_END_TEXT.no_route, /couldn't reach each other/);
  assert.match(CALL_END_TEXT.no_route, /chat still works/);
  assert.match(ui, /noRoute \? "no_route"/);
});
