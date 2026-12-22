// Chat sounds (owner, 22 Dec 2026): a sound when a message arrives and when one is sent, with an on/off switch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the two sounds ship with the site and are small", () => {
  for (const f of ["public/sounds/flame-message.mp3", "public/sounds/flame-sent.mp3"]) {
    const size = statSync(new URL(`../${f}`, import.meta.url)).size;
    assert.ok(size > 1000 && size < 40_000, `${f} is ${size} bytes`);
  }
  assert.match(read("scripts/make-chat-sounds.py"), /CC0/);
});

test("the chat room plays a sound for incoming and sent messages, and the app-wide alert skips the open chat", () => {
  const room = read("src/components/messages/ChatRoom.tsx");
  assert.match(room, /playChatSound\("message"\)/);
  assert.match(room, /playChatSound\("sent"\)/);
  assert.match(room, /OPEN_CHAT\.id = conv/);
  const alerts = read("src/components/messages/ChatSounds.tsx");
  assert.match(alerts, /OPEN_CHAT\.id === c\.id\) return/);
  assert.match(alerts, /last_sender_id === me/);
  assert.match(read("src/app/(member)/layout.tsx"), /<ChatAlerts \/>/);
});

test("members can turn the sounds off, and off is respected", () => {
  const lib = read("src/lib/chat-sound.ts");
  assert.match(lib, /!== "off"/);
  assert.match(lib, /if \(typeof window === "undefined" \|\| !chatSoundOn\(\)\) return;/);
  assert.match(read("src/app/(member)/messages/page.tsx"), /<ChatSoundToggle \/>/);
});
