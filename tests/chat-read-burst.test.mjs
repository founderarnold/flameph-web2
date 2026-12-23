// A chat that is open marks every new message read, even two in a row (owner, 23 Dec 2026: "users have replied already
// but the unread messages are still up"). Before, a message arriving within 1.5 seconds of the last read mark was skipped
// and stayed unread in the list and on the Messages icon.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const room = readFileSync(new URL("../src/components/messages/ChatRoom.tsx", import.meta.url), "utf8");

test("a read mark inside 1.5 seconds is sent a moment later, not skipped", () => {
  assert.doesNotMatch(room, /Date\.now\(\) - markRead\.current < 1500\) return;/);
  assert.match(room, /const wait = 1500 - \(Date\.now\(\) - markRead\.current\);/);
  assert.match(room, /markLater\.current = window\.setTimeout\(\(\) => \{ if \(document\.visibilityState === "visible"\) mark\(\); \}, wait \+ 50\)/);
  assert.match(room, /useEffect\(\(\) => \(\) => window\.clearTimeout\(markLater\.current\), \[\]\)/, "the waiting mark is dropped when the chat closes");
  assert.match(room, /rpc\("mark_conversation_read", \{ p_conversation: conv \}\)\.then\(\(\) => askRecount\(\), \(\) => \{\}\)/, "badges count again");
});
