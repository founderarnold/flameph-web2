// FLAME PH Chat, Phase 6: chat words in English, Taglish and Bisaya (MarketplacePH's word file, shared by the four
// sites), the chat language picker, and the opt-in Translate button in business chats only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { keepSafe, putBack, protectedRanges, translateText, makeLimiter } from "../src/lib/chat-translate.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const words = JSON.parse(read("src/messages/chat-words.json"));
const holes = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
const google = (change, from = "ceb") => async (_url, init) => {
  const q = JSON.parse(init.body).q;
  return new Response(JSON.stringify({ data: { translations: [{ translatedText: change(q), detectedSourceLanguage: from }] } }), { status: 200 });
};

test("the chat word file has English, Taglish and Bisaya for every word, with the same {holes}", () => {
  const keys = Object.keys(words.en);
  assert.ok(keys.length >= 180);
  for (const l of ["fil", "ceb"]) assert.deepEqual(Object.keys(words[l]).sort(), [...keys].sort(), l);
  for (const k of keys) for (const l of ["fil", "ceb"]) {
    assert.equal(holes(words[l][k]), holes(words.en[k]), `${l} ${k}`);
    assert.ok(words[l][k].trim(), `${l} ${k}`);
  }
  // MarketplacePH's own chat words are in it, as MarketplacePH has them.
  assert.equal(words.en["chat.placeholder"], "Type a message");
  assert.equal(words.fil["chat.qr1"], "Available pa po ba ito?");
  assert.equal(words.ceb["chat.qr1"], "Naa pa ba ni?");
});

test("the four sites use the same word file and the same Translate rules (copies are byte-for-byte equal)", () => {
  const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 12);
  // The same fingerprints are checked in flameph-web2, marketplaceph, managerspizza and negosyodepot. Change all four together.
  assert.equal(sha(read("src/messages/chat-words.json")), "fd80afe883ea");
  assert.equal(sha(read("src/lib/chat-translate.ts")), "97b57241c432");
  assert.match(read("src/lib/chat-translate.ts"), /The same file is in flameph-web2, marketplaceph, managerspizza and negosyodepot/);
});

test("Translate never sends amounts, phone numbers, references or links, and puts them back exactly", async () => {
  const msg = "Pila ang 3 ka kahon? ₱1,500.50 ra? GCash 0917 123 4567, ref ORD-2026-0042. https://flameph.org/x sales@shop.ph";
  const pieces = protectedRanges(msg).map(([a, b]) => msg.slice(a, b));
  assert.deepEqual(pieces, ["3", "₱1,500.50", "0917 123 4567", "ORD-2026-0042", "https://flameph.org/x", "sales@shop.ph"]);
  const k = keepSafe(msg);
  assert.doesNotMatch(k.text.replace(/\[\[\d+\]\]/g, ""), /\d/);
  assert.equal(putBack(k.text.replace("[[2]]", ""), k.pieces), null);
  assert.equal(putBack(k.text + " 999", k.pieces), null);
  const r = await translateText(msg, "en", "k", { fetchImpl: google((h) => h.replace("Pila ang", "How much for")) });
  assert.equal(r.ok, true);
  for (const p of pieces) assert.ok(r.text.includes(p), p);
  const bad = await translateText(msg, "en", "k", { fetchImpl: google((h) => h.replace('<span translate="no" class="notranslate">[[2]]</span>', "1500")) });
  assert.deepEqual(bad, { ok: false, code: "unsafe" });
  assert.deepEqual(await translateText("Salamat", "en", undefined), { ok: false, code: "off" });
  const lim = makeLimiter(2, 1000);
  assert.deepEqual([lim("a", 0), lim("a", 1), lim("a", 2), lim("a", 1200)], [true, true, false, true]);
});

test("Translate is for business chats only, read as the member (row level security), and asks first", () => {
  const route = read("src/app/api/messages/translate/route.ts");
  assert.match(route, /requestClient\(\)/);
  assert.doesNotMatch(route, /SERVICE_ROLE|createAdminClient|service_role/i);
  assert.match(route, /b\.consent !== true/);
  assert.match(route, /business_id\) return no\("not_business", 403\)/);
  assert.doesNotMatch(route, /group_messages/);
  const page = read("src/app/(member)/messages/[id]/page.tsx");
  assert.match(page, /const translate = Boolean\(business\) && translateConfigured\(\)/);
  assert.match(read("src/app/(member)/messages/team/[id]/page.tsx"), /translate=\{translateConfigured\(\)( && sw\.on\.languages)?\}/); // 0073: Phase 6 switch
  assert.doesNotMatch(read("src/components/messages/GroupRoom.tsx"), /TranslateButton/);
  const room = read("src/components/messages/ChatRoom.tsx");
  assert.match(room, /props\.translate && !side && !gone && caption/);
  const ui = read("src/components/messages/ChatLanguage.tsx");
  assert.match(ui, /always \|\| readConsent\(\) \? void run\(\) : setView\(\{ s: "ask" \}\)/);
  assert.match(ui, /min-h-12/);
});

test("chat screens take their words from the word file, in the chosen language", () => {
  const room = read("src/components/messages/ChatRoom.tsx");
  for (const s of [">Load earlier messages", "Say hello. Only you", "is typing…", "Write to ${otherName}"]) assert.ok(!room.includes(s), s);
  assert.match(room, /t\("chat\.write_to", \{ name: otherName \}\)/);
  for (const p of ["src/app/(member)/messages/[id]/page.tsx", "src/app/(member)/messages/team/[id]/page.tsx", "src/app/(member)/messages/g/[id]/page.tsx"]) {
    assert.match(read(p), /<ChatWordsProvider lang=\{lang\} words=\{words\}>/, p);
  }
});
