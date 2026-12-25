// "Open our chat, I'm calling" (owner, 25 Dec 2026): when a call doesn't go through, send a real chat message with a
// link (their phone gets a message alert) instead of only a line that flashes on the screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { REMINDER_GAP_MS, chatLinkFor, mayAutoSend, needsReminder, reminderKey, reminderNote, reminderText } from "../src/lib/call-reminder.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ui = read("src/components/messages/VoiceCall.tsx");
const screen = read("src/components/messages/CallScreen.tsx");

test("the message goes only when the caller's call didn't go through before anyone picked up", () => {
  for (const end of ["no_answer", "busy", "failed", "no_route"]) {
    assert.equal(needsReminder(end, "calling", "caller"), true, end);
    assert.equal(needsReminder(end, "ringing", "caller"), true, end);
  }
  // Caller gave up while it still said "Calling…" (their phone never showed the call): yes. While it rang: no.
  assert.equal(needsReminder("cancelled", "calling", "caller"), true);
  assert.equal(needsReminder("cancelled", "ringing", "caller"), false);
  // After they answered, they already have the chat open: no message.
  assert.equal(needsReminder("failed", "connecting", "caller"), false);
  assert.equal(needsReminder("lost", "connected", "caller"), false);
  assert.equal(needsReminder("hung_up", "connected", "caller"), false);
  // The person being called never sends it.
  assert.equal(needsReminder("no_answer", "calling", "callee"), false);
  assert.equal(needsReminder("missed", "incoming", "callee"), false);
  assert.equal(needsReminder("no_answer", "calling", null), false);
});

test("at most one automatic message per chat every 10 minutes", () => {
  assert.equal(REMINDER_GAP_MS, 600_000);
  const now = 1_800_000_000_000;
  assert.equal(mayAutoSend(null, now), true);
  assert.equal(mayAutoSend(now - 60_000, now), false);
  assert.equal(mayAutoSend(now - REMINDER_GAP_MS, now), true);
  assert.equal(mayAutoSend(Number.NaN, now), true);
  assert.equal(reminderKey("abc"), "flame_call_reminder_abc");
});

test("the message has a tappable link to the same chat", () => {
  const link = chatLinkFor("https://chat.flameph.org/", "11111111-2222-4333-8444-555555555555");
  assert.equal(link, "https://chat.flameph.org/messages/11111111-2222-4333-8444-555555555555");
  assert.match(reminderText("now", link), /calling you on FLAME PH now.*open our chat.*https:\/\/chat\.flameph\.org\/messages\//);
  assert.match(reminderText("after", link), /tried to call you.*keep it open.*https:\/\//);
  assert.ok(reminderText("after", link).length < 300);
  assert.match(reminderNote("sent", "Angel Dela Cruz"), /^We sent Angel a chat message/);
  assert.match(reminderNote("ready", "Angel"), /^Send Angel a message/);
});

test("the call box sends it as a normal chat message, once, and keeps the end screen up", () => {
  const send = ui.slice(ui.indexOf("const sendReminder"), ui.indexOf("const finish"));
  assert.match(send, /sendMessageLive\(conversationId, text, id, null, false\)/);
  assert.match(send, /remindedRef\.current = true/);
  assert.match(send, /markReminder\(conversationId\)/);
  const fin = ui.slice(ui.indexOf("const finish"), ui.indexOf("const finish") + 3000);
  assert.match(fin, /needsReminder\(noRoute \? "no_route" : end, phaseRef\.current, roleRef\.current\)/);
  assert.match(fin, /if \(remindedRef\.current\)/);
  assert.match(fin, /mayAutoSend\(lastReminder\(conversationId\)\)\) sendReminder\("after"\)/);
  // The end screen no longer closes by itself after 4 seconds when the call didn't go through.
  assert.ok(fin.indexOf("return;", fin.indexOf("if (remind)")) < fin.indexOf("4000"));
  // A new call starts fresh.
  assert.match(ui, /setReminder\(null\); remindedRef\.current = false;/);
  assert.doesNotMatch(ui, /If nothing happens, send a message/);
});

test("the call screen shows a button while calling, and Call again on the end screen", () => {
  assert.match(screen, /p\.phase === "calling" && p\.onRemind && <RemindButton/);
  assert.match(screen, /p\.phase === "ended" && p\.reminder && <RemindBox/);
  assert.match(screen, /Open our chat, I'm calling/);
  assert.match(screen, /data-call-again/);
  assert.match(screen, /min-h-12/);
});
