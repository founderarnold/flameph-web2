// Owner ask 23 Dec 2026: voice notes said "Please allow the microphone…" (the site itself blocked the microphone), and
// unread counts stayed up after chats were read or answered. See src/lib/voice-help.ts, src/lib/unread-count.ts and
// src/lib/live-counts.ts.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const words = JSON.parse(await read("src/messages/voice-words.json"));
const load = async (p, swap = {}) => {
  let src = await read(p);
  for (const [from, to] of Object.entries(swap)) src = src.replace(from, to);
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
};
const V = await load("src/lib/voice-help.ts", { 'import words from "@/messages/voice-words.json";': `const words = ${JSON.stringify(words)};` });
const U = await load("src/lib/unread-count.ts");
const M = await load("src/lib/messages.ts");
const L = await load("src/lib/linked-threads.ts");
const C = await load("src/lib/live-counts.ts");

test("the microphone and camera are allowed on our own pages only (camera: paid video calls, Step 15)", async () => {
  const cfg = await read("next.config.ts");
  assert.match(cfg, /"Permissions-Policy", value: "camera=\(self\), microphone=\(self\), geolocation=\(self\)"/);
  assert.doesNotMatch(cfg, /value: "[^"]*microphone=\(\)/);
});

test("browser errors become plain problems with their own help", () => {
  assert.equal(V.micProblem({ name: "NotAllowedError" }), "blocked");
  assert.equal(V.micProblem({ name: "SecurityError" }), "blocked");
  assert.equal(V.micProblem({ name: "NotFoundError" }), "no_mic");
  assert.equal(V.micProblem({ name: "NotReadableError" }), "busy");
  assert.equal(V.micProblem({ name: "TypeError" }), "unsupported");
  assert.equal(V.micProblem(null), "blocked");
});

test("steps for the member's own phone and browser, in English, Taglish and Bisaya", () => {
  assert.equal(V.micDevice("Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile"), "android");
  assert.equal(V.micDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile Safari"), "iphone-safari");
  assert.equal(V.micDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) CriOS/131 Mobile"), "iphone-other");
  assert.equal(V.micDevice("Mozilla/5.0 (Linux; Android 14) [FB_IAB/FB4A;FBAV/480.0]"), "inapp");
  assert.equal(V.micDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/131"), "desktop");
  for (const lang of ["en", "fil", "ceb"]) {
    assert.deepEqual(Object.keys(words[lang]).sort(), Object.keys(words.en).sort(), `${lang} has every word`);
    for (const d of ["android", "iphone-safari", "iphone-other", "inapp", "desktop"]) {
      const steps = V.unblockSteps(d, lang);
      assert.equal(steps.length, 3);
      for (const s of steps) assert.ok(s && !s.startsWith("steps."), `${lang} ${d}: ${s}`);
    }
  }
  assert.equal(V.voiceT("xx")("ask.ok"), "Allow microphone"); // unknown language: English
});

test("explain first only when the browser is about to ask; hold-to-talk only once allowed", () => {
  assert.equal(V.needsExplainer("prompt", true), true);
  assert.equal(V.needsExplainer("granted", false), false);
  assert.equal(V.needsExplainer("denied", false), false); // blocked: the steps show instead, after the browser says no
  assert.equal(V.needsExplainer("unknown", false), true);
  assert.equal(V.needsExplainer("unknown", true), false);
  assert.equal(V.canHold("granted"), true);
  assert.equal(V.canHold("prompt"), false);
});

test("the recorder: tap or hold, Stop to listen first, 48px buttons, a help panel instead of a one-line error", async () => {
  const r = await read("src/components/messages/VoiceRecorder.tsx");
  for (const s of ["onPointerDown", "pointerup", "pointercancel", 'finish("review")', 'finish("drop")', 'finish("send")', "role=\"dialog\"", "aria-modal", "unblockSteps(", "navigator.permissions", "isSecureContext", "size-12", "min-h-12", "touch-none"])
    assert.ok(r.includes(s), s);
  assert.doesNotMatch(r, /onError\("mic_blocked"\)/);
  const extras = await read("src/components/messages/ChatExtras.tsx");
  assert.match(extras, /export \{ VoiceRecorder \} from "@\/components\/messages\/VoiceRecorder"/);
  assert.match(await read("src/components/messages/ChatRoom.tsx"), /className="relative flex items-end gap-2"/);
});

test("one unread rule: a chat I answered is not unread, and the number counts chats like the list", () => {
  const me = "a";
  const c = { member_a: "a", member_b: "b", last_message_at: "2026-12-23T10:00:00Z", last_sender_id: "b", a_read_at: "2026-12-23T09:00:00Z", b_read_at: null };
  for (const x of [c, { ...c, a_read_at: "2026-12-23T10:01:00Z" }, { ...c, last_sender_id: "a" }, { ...c, a_read_at: null }, { ...c, last_message_at: null }])
    assert.equal(U.convUnread(x, me), M.hasUnread(x, me), "same as the list's rule");
  const on = { team: true, hub: true };
  // Three unread messages in one chat count as one chat; a chat I replied to (even without opening it again) counts 0.
  assert.equal(U.unreadChatTotal([c, { ...c, last_sender_id: "a" }], [], me, on), 1);
  // A business chat whose team side lives in the Team inbox isn't counted here (the Team inbox has its own number)...
  const biz = { ...c, customer_id: "b" };
  assert.equal(U.unreadChatTotal([biz], [], me, on), 0);
  // ...unless the Team inbox is switched off, when the owner answers it in Messages.
  assert.equal(U.unreadChatTotal([biz], [], me, { ...on, team: false }), 1);
  assert.equal(U.unreadChatTotal([{ ...c, customer_id: "a" }], [], me, on), 1); // I'm the customer
  // Other sites' chats: one per chat with unread messages; none when "one inbox" is off.
  assert.equal(U.unreadChatTotal([], [3, 0, 1], me, on), 2);
  assert.equal(U.unreadChatTotal([], [3, 0, 1], me, { ...on, hub: false }), 0);
});

test("the top bar, the other sites' All chats link and RideSafe all use the same number", async () => {
  const data = await read("src/lib/member-shell-data.ts");
  assert.match(data, /\.neq\("last_sender_id", userId\)/);
  assert.match(data, /unreadChatTotal\(convs, /);
  assert.match(await read("src/app/api/ecosystem/chat-unread/route.ts"), /unreadChatsFor\(admin, userId, \(\) => myChatSwitches\(admin, userId\)\)/);
  assert.match(await read("src/app/(member)/messages/page.tsx"), /shownInMessages\(c, user\.id, sw\.on\.team\)/);
  assert.doesNotMatch(await read("src/app/ridesafe/RideSafeHome.tsx"), /unread_direct_messages/);
});

test("a late read from another site still clears its unread number, but never raises it or clears a newer message", () => {
  const t = Date.parse("2026-12-23T10:05:00Z");
  assert.equal(L.lowersUnread(2, 0, t, t - 4 * 60 * 1000), true); // NegosyoDepot: alert time vs message time
  assert.equal(L.lowersUnread(2, 3, t, t - 60 * 1000), false); // never raises
  assert.equal(L.lowersUnread(2, 0, t, t - 16 * 60 * 1000), false); // far older: a newer message may be waiting
  assert.equal(L.lowersUnread(0, 0, t, t - 60 * 1000), false); // nothing to lower
});

test("counts stay live: Realtime, page moves, chat reads and the Back button", async () => {
  const strip = await read("src/components/shell/AlertStrip.tsx");
  for (const s of ["RECOUNT_EVENT", "shareCounts(n, asked)", 'table: "conversations", filter: `member_a=eq.${me}`', 'table: "linked_threads"', "}, [path]);", '"pageshow"'])
    assert.ok(strip.includes(s), s);
  const header = await read("src/components/Header.tsx");
  assert.match(header, /HeaderCountLink kind="unread" initial=\{member\.unread\}/);
  assert.match(header, /HeaderCountLink kind="inbox" initial=\{member\.inbox\}/);
  assert.match(await read("src/components/MobileMenuBody.tsx"), /useLiveCount\("unread", member\?\.unread \?\? 0\)/);
  assert.match(await read("src/components/messages/ChatRoom.tsx"), /rpc\("mark_conversation_read", \{ p_conversation: conv \}\)\.then\(\(\) => askRecount\(\)/);
  assert.match(await read("src/components/messages/ConversationsLive.tsx"), /isRestoredRender\(renderId\)\) router\.refresh\(\)/);
  assert.equal(C.isRestoredRender("r1"), false);
  assert.equal(C.isRestoredRender("r1"), true);
  assert.equal(C.isRestoredRender("r2"), false);
});

test("shared counts: a late, older answer never replaces a newer one", () => {
  const seen = [];
  globalThis.window = Object.assign(new EventTarget(), {});
  globalThis.CustomEvent ??= class extends Event { constructor(n, o) { super(n); this.detail = o?.detail; } };
  window.addEventListener(C.COUNTS_EVENT, (e) => seen.push(e.detail.unread));
  C.shareCounts({ unread: 3, inbox: 0 }, 2000);
  C.shareCounts({ unread: 5, inbox: 0 }, 1000); // asked earlier, answered later
  assert.deepEqual(seen, [3]);
  assert.equal(C.lastCounts().unread, 3);
  delete globalThis.window;
});
