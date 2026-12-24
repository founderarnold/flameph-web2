// Phase 7 Step 6: call lines in the chat, the call history, the missed-call bar and the lock-screen alert words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CALL_ALERT_TEXT, callLineFor, callsBetween, durationText, isMissedFor } from "../src/lib/call-lines.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const A = "a", B = "b";
const call = (x) => ({ id: "c", conversation_id: "v", caller_id: A, callee_id: B, status: "ended", end_reason: "completed",
  started_at: "2026-12-24T01:00:00Z", answered_at: null, ended_at: "2026-12-24T01:01:00Z", duration_seconds: null, ...x });

test("durations read like a phone's", () => {
  assert.equal(durationText(0), "less than 1 min");
  assert.equal(durationText(59), "less than 1 min");
  assert.equal(durationText(240), "4 min");
  assert.equal(durationText(3900), "1 h 5 min");
  assert.equal(durationText(7200), "2 h");
});

test("each ending, from each side", () => {
  const done = call({ answered_at: "2026-12-24T01:00:05Z", duration_seconds: 245 });
  assert.equal(callLineFor(done, A, "Ben Santos").text, "Call ended · 4 min");
  assert.equal(callLineFor(done, B, "Ana Reyes").text, "Call ended · 4 min");
  const gaveUp = call({ end_reason: "cancelled" });
  assert.deepEqual([callLineFor(gaveUp, B, "Ana Reyes").text, callLineFor(gaveUp, B, "Ana Reyes").tone], ["Missed call from Ana", "missed"]);
  assert.equal(callLineFor(gaveUp, A, "Ben Santos").text, "Call cancelled");
  const noAnswer = call({ end_reason: "missed" });
  assert.equal(callLineFor(noAnswer, A, "Ben Santos").text, "Ben didn't answer");
  assert.equal(callLineFor(noAnswer, B, "Ana Reyes").text, "Missed call from Ana");
  const no = call({ end_reason: "declined" });
  assert.equal(callLineFor(no, A, "Ben Santos").text, "Ben declined the call");
  assert.equal(callLineFor(no, B, "Ana Reyes").text, "You declined a call");
  assert.equal(callLineFor(call({ end_reason: "busy" }), B, "Ana").text, "Missed call from Ana (you were on another call)");
  assert.equal(callLineFor(call({ end_reason: "failed" }), A, "Ben").text, "Call couldn't connect");
  // Only the person called can have a missed call; a declined call isn't "missed".
  assert.equal(isMissedFor(gaveUp, A), false);
  assert.equal(isMissedFor(no, B), false);
  assert.equal(callLineFor(gaveUp, B, "Ana").callBack, true);
});

test("calls sit between the right messages", () => {
  const cs = [call({ id: "1", started_at: "2026-12-24T01:00:00Z" }), call({ id: "2", started_at: "2026-12-24T03:00:00Z" })];
  assert.deepEqual(callsBetween(cs, null, "2026-12-24T02:00:00Z").map((c) => c.id), ["1"]);
  assert.deepEqual(callsBetween(cs, "2026-12-24T02:00:00Z", null).map((c) => c.id), ["2"]);
  assert.deepEqual(callsBetween(cs, "2026-12-24T01:00:00Z", "2026-12-24T03:00:00Z").map((c) => c.id), ["2"]);
});

test("lock-screen alerts: nothing private", () => {
  assert.deepEqual(CALL_ALERT_TEXT.ring, { title: "Incoming call on FLAME PH", body: "Tap to open." });
  assert.deepEqual(CALL_ALERT_TEXT.missed, { title: "Missed call on FLAME PH", body: "Tap to open." });
  const route = read("src/app/api/calls/alert/route.ts");
  // The call is read with the member's own sign-in and must be theirs; the server key only finds alert devices.
  assert.match(route, /c\.caller_id !== auth\.user\.id\) return no\("not_found", 404\)/);
  assert.doesNotMatch(route, /admin\.from\("(calls|call_signals|direct_messages)"/);
  assert.match(route, /title: text\.title, body: text\.body/);
  assert.match(route, /\.on\.voice_calls\) return no\("off"/);
});

test("ringing on any member page, missed-call bar, history", () => {
  const card = read("src/components/messages/IncomingCalls.tsx");
  assert.match(read("src/app/(member)/layout.tsx"), /<IncomingCalls \/>/);
  assert.match(card, /filter: `callee_id=eq\.\$\{id\}`/);          // only calls TO this member
  assert.match(card, /aria-label=\{`Answer call from/);
  assert.match(card, /aria-label=\{`Decline call from/);
  assert.match(card, /min-h-14/);
  assert.match(card, /router\.push\(`\/messages\/\$\{c\.conversation_id\}\?answer=\$\{c\.id\}`\)/);
  // Only a time is kept on the phone, never a name or call details.
  assert.match(card, /localStorage\.setItem\(SEEN_KEY, new Date\(\)\.toISOString\(\)\)/);
  const hist = read("src/app/(member)/messages/calls/page.tsx");
  assert.match(hist, /\.or\(`caller_id\.eq\.\$\{user\.id\},callee_id\.eq\.\$\{user\.id\}`\)/);
  assert.match(hist, /Calls are never recorded/);
});
