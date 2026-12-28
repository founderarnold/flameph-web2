// Chat look and feel (24 Dec 2026): closer to other messaging apps, without changing what the chat does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const room = read("src/components/messages/ChatRoom.tsx");
const page = read("src/app/(member)/messages/[id]/page.tsx");
const list = read("src/app/(member)/messages/page.tsx");
const css = read("src/app/globals.css");

test("bubbles from the same person a few minutes apart are drawn as one group", () => {
  assert.match(room, /const GROUP_MS = 5 \* 60 \* 1000/);
  assert.match(room, /rounded-tr-md/);
  assert.match(room, /rounded-bl-md/);
});

test("time and ✓ / ✓✓ sit inside the bubble, read aloud as Sent or Seen", () => {
  assert.match(room, /aria-label=\{t\("chat\.seen"\)\}[^>]*>✓✓</);
  assert.match(room, /aria-label=\{t\("chat\.sent"\)\}[^>]*>✓</);
  assert.match(room, /absolute bottom-1\.5 right-2\.5/);
});

test("the ⋯ menu sits beside the bubble, opens on long press too, and holds Report; Report link stays when there is no menu", () => {
  assert.match(room, /onContextMenu=\{menuButton/);
  assert.match(room, /icon: "🚩"/);
  assert.match(room, /!menuButton && \(/);
  assert.match(room, /grid size-11 shrink-0 place-items-center rounded-full/);
});

test("typing shows three moving dots (still read aloud), and they stop for people who turn motion off", () => {
  assert.match(room, /className="chat-typing /);
  assert.match(room, /t\("chat\.typing", \{ name: otherName \}\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.chat-typing/);
});

test("one-row write box: 48px ＋, round paper-plane Send, microphone when empty (Send stays until the page is ready)", () => {
  assert.match(room, /grid size-12 shrink-0 place-items-center rounded-full text-primary/);
  assert.match(room, /aria-label=\{t\("chat\.send"\)\}[^>]*\n?[^>]*size-12/);
  assert.match(room, /!\(micInstead && ready\)/);
  assert.match(room, /props\.callButton && /);
});

test("chat top bar: Back, photo, name to their page, sticks under the site bar; the call code is not changed", () => {
  assert.match(page, /sticky top-\[var\(--shell-top,3\.5rem\)\]/);
  assert.match(room, /setProperty\("--shell-top"/);
  assert.match(page, /<Avatar name=\{name\} src=\{photo\} size=\{44\} \/>/);
  // Step 11: the same props now go to the call slot; the call box itself lives in the site frame (CallDock).
  assert.match(page, /\{showCall && <CallSlotButton conversationId=\{id\} me=\{user\.id\} otherName=\{name\} permission=\{String\(callAnswer\)\} relayOn=\{sw\.on\.call_relay\} helpOn=\{sw\.on\.call_browser_help\} videoOn=\{videoOn\} \/>\}/);
});

test("chat list: photos, ✓ / ✓✓ on my last message, rounded search bar", () => {
  assert.match(list, /memberPhotos\(supabase/);
  assert.match(list, /<Avatar name=\{name\} src=\{photo\} size=\{48\} \/>/);
  assert.match(list, /seen \? "✓✓" : "✓"/);
  assert.match(list, /rounded-full pl-11/);
});

test("the floating FLAME AI button hides on chat screens so it never covers Send or Call", () => {
  assert.match(css, /body:has\(\[data-chat-composer\]\) \[data-fab="flame-ai"\] \{ display: none; \}/);
  assert.match(read("src/components/KaFlameFab.tsx"), /data-fab="flame-ai"/);
});
