// A richer chat, like the top messengers (25 Dec 2026). Pure rules from src/lib/chat-rich.ts, plus checks that the chat
// screen uses them. No database change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const rich = await import("../src/lib/chat-rich.ts");
const room = read("src/components/messages/ChatRoom.tsx");
const screen = read("src/components/messages/CallScreen.tsx");

test("only 1 to 3 emoji show big", () => {
  for (const [t, n] of [["😂", 1], ["👍🏽", 1], ["❤️❤️❤️", 3], ["🇵🇭", 1], ["👨‍👩‍👧", 1], [" 🎉 🎉 ", 2]]) assert.equal(rich.bigEmojiCount(t), n, t);
  for (const t of ["hi 😂", "😂😂😂😂", "1", "ok", "", null]) assert.equal(rich.bigEmojiCount(t), 0, String(t));
});

test("only web links become links; the full stop after a link stays text", () => {
  const parts = rich.linkParts("See https://flameph.org/x. and www.google.com javascript:alert(1) http://x");
  const links = parts.filter((p) => p.kind === "link").map((p) => p.href);
  assert.deepEqual(links, ["https://flameph.org/x", "https://www.google.com"]);
  assert.equal(parts.map((p) => p.text).join(""), "See https://flameph.org/x. and www.google.com javascript:alert(1) http://x");
});

test("emoji go in at the cursor; recent list has no repeats", () => {
  assert.deepEqual(rich.insertAt("helo", 2, 2, "😀"), { value: "he😀lo", cursor: 4 });
  assert.deepEqual(rich.insertAt("abc", 1, 3, "!"), { value: "a!", cursor: 2 });
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  assert.deepEqual(rich.addRecentEmoji(["😀", "👍"], "👍"), ["👍", "😀"]);
});

test("voice note speeds go 1, 1.5, 2, then back to 1", () => {
  assert.equal(rich.nextSpeed(1), 1.5); assert.equal(rich.nextSpeed(1.5), 2); assert.equal(rich.nextSpeed(2), 1);
});

test("the chat screen uses the new pieces", () => {
  assert.match(room, /<MessageText text=\{m\.body\}/);
  assert.match(room, /data-big-emoji=\{big\}/);
  assert.match(room, /<SwipeRow onReply=/);
  assert.match(room, /<EmojiButton onPick=\{addEmoji\}/);
  assert.match(room, /<WallpaperPicker value=\{wall\}/);
  assert.match(room, /data-unseen-below/);
  assert.match(room, /data-call-back/);
  assert.match(room, /START_CALL_EVENT/);
});

test("links open safely in a new tab", () => {
  assert.match(read("src/components/messages/ChatRich.tsx"), /target="_blank" rel="noopener noreferrer nofollow ugc"/);
});

test("call screens: answer, decline, message instead, small green bar", () => {
  assert.match(screen, /ariaLabel=\{`Answer call from \$\{p\.otherName\}`\}/);
  assert.match(screen, /ariaLabel=\{`Decline call from \$\{p\.otherName\}`\}/);
  assert.match(screen, /data-call-message-instead/);
  assert.match(screen, /Tap to go back to the call/);
  assert.match(screen, /createPortal/);
  assert.equal(rich.CALL_QUICK_LINES.length, 4);
});
