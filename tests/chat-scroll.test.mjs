// Owner, 22 Dec 2026: sending a message jumped the screen down to the page footer. "The bottom" of a chat is the
// newest message just above the write box, never the end of the page.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("chat scrolls to the newest message, not to the end of the page", async () => {
  const c = await readFile(new URL("../src/components/messages/ChatRoom.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(c, /scrollTo\(\{ top: document\.documentElement\.scrollHeight/);
  assert.match(c, /function newestGap\(\)/);
  assert.match(c, /id="chat-messages"/);
  assert.match(c, /focus\(\{ preventScroll: true \}\)/);
});
