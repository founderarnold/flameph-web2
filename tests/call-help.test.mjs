// Phase 7 Step 9: help when a call can't start in this browser (Facebook/Messenger browser, microphone off, no internet).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  blockBefore, blockAfterMic, chatLink, openInBrowserHref, helpDevice, isInAppBrowser, isNetworkError, helpLang, helpT, HELP_WORDS, micSteps,
} from "../src/lib/call-help.ts";
import { CALL_SWITCHES, DEFAULT_CHAT_MODES } from "../src/lib/chat-switches.ts";

const ok = { media: true, peer: true, secure: true, online: true, mic: "prompt" };
const ID = "ab74a425-b842-483e-8804-80b1134245de";

test("checks what the browser can do, not its name; no internet comes first", () => {
  assert.equal(blockBefore(ok), null);
  assert.equal(blockBefore({ ...ok, media: false }), "cant_call");
  assert.equal(blockBefore({ ...ok, peer: false }), "cant_call");
  assert.equal(blockBefore({ ...ok, secure: false }), "cant_call");
  assert.equal(blockBefore({ ...ok, mic: "denied" }), "mic_denied");
  assert.equal(blockBefore({ ...ok, media: false, online: false }), "no_connection");
  // A Messenger browser that CAN do calls carries on normally.
  assert.equal(blockBefore({ ...ok, mic: "unknown" }), null);
});

test("a refused microphone: in an app's browser = open in Chrome/Safari; elsewhere = how to allow it", () => {
  const no = { name: "NotAllowedError" };
  assert.equal(blockAfterMic(no, true), "cant_call");
  assert.equal(blockAfterMic(no, false), "mic_denied");
  assert.equal(blockAfterMic({ name: "NotFoundError" }, false), null);
  assert.equal(blockAfterMic({ name: "TypeError" }, false), "cant_call");
  assert.equal(isNetworkError("TypeError: Failed to fetch"), true);
  assert.equal(isNetworkError("call_blocked"), false);
});

test("the copied link is only this chat's address: no pass, no ?answer, no names", () => {
  assert.equal(chatLink("https://flameph.org/messages/x?answer=1&token=abc", ID), `https://flameph.org/messages/${ID}`);
  assert.throws(() => chatLink("https://flameph.org", "../admin"));
  assert.equal(openInBrowserHref("android", chatLink("https://flameph.org", ID)),
    `intent://flameph.org/messages/${ID}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(`https://flameph.org/messages/${ID}`)};end`);
  assert.equal(openInBrowserHref("iphone", `https://flameph.org/messages/${ID}`), `x-safari-https://flameph.org/messages/${ID}`);
  assert.equal(openInBrowserHref("other", `https://flameph.org/messages/${ID}`), `https://flameph.org/messages/${ID}`);
});

test("device and in-app browser are only used to pick the steps", () => {
  assert.equal(isInAppBrowser("Mozilla/5.0 (Linux; Android 14) [FB_IAB/MESSENGER;FBAV/450.0]"), true);
  assert.equal(isInAppBrowser("Mozilla/5.0 (iPhone) Safari/604.1"), false);
  assert.equal(helpDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_2)"), "iphone");
  assert.equal(helpDevice("Mozilla/5.0 (Linux; Android 14)"), "android");
  assert.deepEqual(micSteps("android"), ["mic.android.1", "mic.android.2"]);
});

test("English and Filipino words: the owner's Filipino line, the Copied words, every key in both", () => {
  assert.equal(helpT("fil")("lead.cant_call"), "Para mas maayos ang inyong voice call, buksan ang FLAME PH CHAT sa Chrome o Safari.");
  assert.equal(helpT("en")("copied"), "Copied. Ready to Paste to Browser");
  assert.equal(helpT("en")("open"), "Open FLAME PH CHAT");
  assert.equal(helpT("en")("keep"), "Continue messaging");
  assert.deepEqual(Object.keys(HELP_WORDS.fil).sort(), Object.keys(HELP_WORDS.en).sort());
  assert.equal(helpLang("ceb"), "fil"); assert.equal(helpLang("en"), "en"); assert.equal(helpLang(undefined), "en");
  for (const l of ["en", "fil"]) for (const v of Object.values(HELP_WORDS[l])) assert.doesNotMatch(v, /end-to-end|encrypted/i);
});

test("the Browser help switch exists and starts OFF; nothing redirects or calls by itself", () => {
  assert.equal(DEFAULT_CHAT_MODES.call_browser_help, "off");
  assert.equal(CALL_SWITCHES.call_browser_help.locked, false);
  const card = readFileSync(new URL("../src/components/messages/CallHelpCard.tsx", import.meta.url), "utf8");
  const lib = readFileSync(new URL("../src/lib/call-help.ts", import.meta.url), "utf8");
  for (const src of [card, lib]) {
    assert.doesNotMatch(src, /location\.(href|assign|replace)\s*=|location\.(assign|replace)\(|window\.open\(/);
    assert.doesNotMatch(src, /getUserMedia\(/);
  }
  const vc = readFileSync(new URL("../src/components/messages/VoiceCall.tsx", import.meta.url), "utf8");
  // The help check runs before the microphone is asked.
  assert.ok(vc.indexOf("blockBefore(able)") < vc.indexOf("getUserMedia(CALL_MEDIA)"));
});
