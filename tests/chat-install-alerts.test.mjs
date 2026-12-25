// FLAME PH Chat Phase 7, Step 12: install FLAME PH CHAT on the phone, and call alerts that keep business details private.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installOfferKind, INSTALL_WORDS } from "../src/lib/chat-install.ts";
import { chatAppManifest, mainManifest } from "../src/lib/app-manifests.ts";
import { CALL_ALERT_TEXT, CALL_ALERT_TTL, CALL_TAP_TEXT } from "../src/lib/call-lines.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const base = { standalone: false, seen: false, hasPrompt: false, installed: false };

test("chat.flameph.org installs as FLAME PH CHAT with the same icons; flameph.org stays FLAME PH", () => {
  const c = chatAppManifest(), m = mainManifest();
  assert.equal(c.name, "FLAME PH CHAT");
  assert.equal(c.start_url, "/");
  assert.equal(c.display, "standalone");
  assert.notEqual(c.id, m.id, "two different apps on the phone");
  assert.deepEqual(c.icons, m.icons, "reuses the existing icons");
  assert.match(read("src/app/manifest.ts"), /isChatHost/);
});

test("install offer: once per phone, never when installed, right steps per phone", () => {
  assert.equal(installOfferKind({ ...base, device: "android", hasPrompt: true }), "prompt");
  assert.equal(installOfferKind({ ...base, device: "android" }), null, "no offer unless Chrome offers installing");
  assert.equal(installOfferKind({ ...base, device: "iphone-safari" }), "iphone-safari");
  assert.equal(installOfferKind({ ...base, device: "iphone-other" }), "iphone-other");
  assert.equal(installOfferKind({ ...base, device: "inapp" }), "inapp");
  assert.equal(installOfferKind({ ...base, device: "android", hasPrompt: true, seen: true }), null, "shown once");
  assert.equal(installOfferKind({ ...base, device: "iphone-safari", standalone: true }), null, "already installed");
  assert.equal(installOfferKind({ ...base, device: "android", hasPrompt: true, installed: true }), null);
  assert.match(INSTALL_WORDS.iphoneSafari, /Add to Home Screen/);
  const offer = read("src/components/chat-app/ChatInstallOffer.tsx");
  assert.match(offer, /setTimeout\(markSeen, 3000\)/);
  assert.match(offer, /markSeen\(\); setClosed\(true\)/);
  assert.match(offer, /data-install-later/);
  assert.match(read("src/components/chat-app/ChatAppFrame.tsx"), /<ChatInstallOffer \/>/);
});

test("call alerts: only after a button that explains why; no names; one per phone", () => {
  const t = read("src/components/PushToggle.tsx");
  assert.match(t, /requestPermission/);
  assert.ok(t.indexOf("requestPermission") > t.indexOf("async function turnOn"), "asked only inside the button's action");
  assert.match(t, /data-call-alert-why/);
  assert.match(t, /flame_push_ep/);
  assert.match(t, /delete\(\)\.eq\("endpoint", last\)/, "older sign-up on the other address is removed");
  assert.match(read("src/app/(member)/messages/settings/page.tsx"), /PushToggle userId=\{user\.id\} compact forCalls/);
  assert.deepEqual(CALL_ALERT_TEXT.ring, { title: "Incoming call on FLAME PH", body: "Tap to open." });
});

test("tapping an alert checks again; an old ring is never shown late", () => {
  const route = read("src/app/api/calls/alert/route.ts");
  assert.match(route, /\?answer=\$\{b\.call\}/);
  assert.match(route, /ttl: CALL_ALERT_TTL\[b\.kind\]/);
  assert.equal(CALL_ALERT_TTL.ring, 60);
  assert.match(read("src/lib/push.ts"), /TTL: opt\.ttl \?\?/);
  const vc = read("src/components/messages/VoiceCall.tsx");
  assert.match(vc, /CALL_TAP_TEXT\.ended/);
  assert.match(CALL_TAP_TEXT.ended, /^Missed call/);
});

test("nothing private kept on the phone: drafts only while the app is open, pages never saved", () => {
  const room = read("src/components/messages/ChatRoom.tsx");
  assert.doesNotMatch(room, /localStorage\.setItem\(draftKey/);
  assert.match(room, /sessionStorage\.setItem\(draftKey/);
  assert.match(room, /clearOldDrafts/);
  const sw = read("public/push-sw.js");
  assert.match(sw, /Pages themselves are NEVER saved/);
});
