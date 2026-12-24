// FLAME PH Chat Phase 7, Step 11: chat.flameph.org is the same site at a second address (same sign-in, same chats).
// These check the address rules, the shared sign-in pass, the log-out and that a call box lives in the site frame.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  authCookieDomain, chatAppBase, chatAppHref, chatAppInternalPath, chatAppShortPath, isChatHost, isChatPassThrough,
  mainSiteBase, mainSiteHref,
} from "../src/lib/chat-app.ts";
import { callDockState, openSlot, resetCallDock, setActiveCall } from "../src/lib/call-dock.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const C = "ab74a425-b842-483e-8804-80b1134245de";

test("only chat.* hosts are the chat app", () => {
  assert.equal(isChatHost("chat.flameph.org"), true);
  assert.equal(isChatHost("chat.localhost:3000"), true);
  for (const h of ["www.flameph.org", "flameph.org", "evilchat.flameph.org", "", null]) assert.equal(isChatHost(h), false, String(h));
});

test("short chat addresses map one to one with /messages pages, both ways", () => {
  const pairs = [["/", "/messages"], [`/c/${C}`, `/messages/${C}`], [`/g/${C}`, `/messages/g/${C}`], [`/g/${C}/info`, `/messages/g/${C}/info`],
    ["/calls", "/messages/calls"], ["/settings", "/messages/settings"], ["/new-group", "/messages/new-group"], ["/join/abcd1234", "/messages/join/abcd1234"]];
  for (const [short, inner] of pairs) {
    assert.equal(chatAppInternalPath(short), inner, short);
    assert.equal(chatAppShortPath(inner), short, inner);
  }
  assert.equal(chatAppInternalPath("/home"), null);
  assert.equal(chatAppInternalPath("/c/not-a-chat"), null);
  assert.equal(chatAppShortPath("/account"), null);
});

test("sign-in, chat pages and files pass through; other site pages do not", () => {
  for (const p of ["/messages", `/messages/${C}`, "/login", "/auth/logout", "/api/calls/alert", "/account/consent", "/_next/x.js", "/icons/a.png", "/manifest.webmanifest"]) assert.equal(isChatPassThrough(p), true, p);
  for (const p of ["/home", "/account", "/admin/chat-launch", "/friends", "/accountx"]) assert.equal(isChatPassThrough(p), false, p);
});

test("the chat app address must be https://chat.… (http only outside production)", () => {
  assert.equal(chatAppBase("https://chat.flameph.org/"), "https://chat.flameph.org");
  assert.equal(chatAppBase("https://evil.example.com"), null);
  assert.equal(chatAppBase("javascript:alert(1)"), null);
  assert.equal(chatAppBase(""), null);
  assert.equal(chatAppHref(`/messages/${C}`, "https://chat.flameph.org"), `https://chat.flameph.org/c/${C}`);
  assert.equal(chatAppHref("/messages", null), null);
  assert.equal(mainSiteBase(""), "https://www.flameph.org");
  assert.equal(mainSiteHref(`/c/${C}`, "https://www.flameph.org"), `https://www.flameph.org/messages/${C}`);
  assert.equal(mainSiteHref("/whatever", "https://www.flameph.org"), "https://www.flameph.org/messages");
});

test("one sign-in pass for the whole domain, only on hosts under it", () => {
  assert.equal(authCookieDomain("www.flameph.org", ".flameph.org"), ".flameph.org");
  assert.equal(authCookieDomain("chat.flameph.org", ".flameph.org"), ".flameph.org");
  assert.equal(authCookieDomain("flameph.org", ".flameph.org"), ".flameph.org");
  assert.equal(authCookieDomain("flameph-web2-git-x.vercel.app", ".flameph.org"), undefined);
  assert.equal(authCookieDomain("notflameph.org", ".flameph.org"), undefined);
  assert.equal(authCookieDomain("www.flameph.org", ""), undefined);
  assert.equal(authCookieDomain("www.flameph.org", "flameph.org"), undefined);
});

test("all three sign-in helpers use the shared domain; log-out clears both copies", () => {
  for (const f of ["src/lib/supabase/server.ts", "src/lib/supabase/browser.ts", "src/middleware.ts"]) assert.match(read(f), /authCookieDomain/, f);
  const out = read("src/app/auth/logout/route.ts");
  assert.match(out, /signOut\(\{ scope: "global" \}\)/);
  assert.match(out, /Domain=/);
  assert.match(out, /Max-Age=0/);
});

test("the chat app is behind the Full chat app switch, Off by default", () => {
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /CHAT_APP_HEADER/);
  assert.match(layout, /full_chat_app/);
  assert.match(layout, /ChatAppSoon/);
  assert.match(read("src/lib/chat-switches.ts"), /full_chat_app: "off"/);
});

test("a call box stays while its call goes on, even after its page has gone", () => {
  const slot = { conversationId: "x1", me: "m", otherName: "Ben", permission: "ok", relayOn: false, helpOn: false };
  resetCallDock();
  const leave = openSlot(slot);
  assert.ok(callDockState().slots.x1);
  setActiveCall("x1", true);
  leave();
  assert.ok(callDockState().slots.x1, "page gone, call on: box stays");
  assert.equal(callDockState().active, "x1");
  setActiveCall("x1", false);
  assert.equal(callDockState().slots.x1, undefined, "call ended: box goes");
  const leave2 = openSlot({ ...slot, conversationId: "x2" });
  leave2();
  assert.equal(callDockState().slots.x2, undefined, "no call: box goes with its page");
  assert.match(read("src/app/layout.tsx"), /<CallDock \/>/);
  assert.match(read("src/app/(member)/messages/[id]/page.tsx"), /CallSlotButton/);
});
