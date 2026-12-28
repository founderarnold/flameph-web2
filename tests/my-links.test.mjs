// Step 3 of the share links review (owner GO 28 Dec 2026): one share sheet everywhere, My links with results, picture
// previews, invite credit from offer links, and counting opened links (0082, tested on a local copy with
// supabase/tests/0082-database-tests.sql).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const load = async (path) => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(await read(path), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64")}`);
const K = await load("src/lib/share-kit.ts"), O = await load("src/lib/share-opens.ts"), L = await load("src/lib/my-links.ts"), S = await load("src/lib/share-earn.ts");
const url = "https://www.flameph.org/s/abcdefghij";
const keys = (o) => K.shareTargets({ url, title: "T", text: "Hello & hi", ...o }).map((t) => t.key);

test("one set of share buttons; Messenger and SMS only where they work", () => {
  assert.deepEqual(keys({ phone: true }), ["messenger", "facebook", "viber", "sms", "whatsapp", "telegram", "email"]);
  assert.deepEqual(keys({ phone: false }), ["facebook", "viber", "whatsapp", "telegram", "email"], "a computer without a Facebook app id has no Messenger button that opens Facebook");
  assert.equal(keys({ phone: false, fbAppId: "1" })[0], "messenger");
  for (const t of K.shareTargets({ url, title: "T", text: "Hello & hi", phone: true })) assert.ok(t.href.includes(encodeURIComponent(url)), t.key);
  assert.match(K.shareTargets({ url, title: "T", text: "Hello & hi", phone: true }).find((t) => t.key === "sms").href, /^sms:\?&body=Hello%20%26%20hi%0A%0A/);
  assert.equal(K.isPhone("Mozilla/5.0 (Windows NT 10.0) Chrome", 10), false, "a laptop with a touch screen is not a phone");
  assert.equal(K.isPhone("Mozilla/5.0 (Macintosh) Safari", 5), true, "an iPad calls itself a Mac");
});

test("no other page builds its own share buttons", () => {
  const out = execFileSync("git", ["grep", "-lE", "fb-messenger:|sharer\\.php|viber://forward|t\\.me/share", "--", "src"], { cwd: new URL("..", import.meta.url), encoding: "utf8" }).trim().split("\n").filter((f) => !f.startsWith("src/calculators/"));
  assert.deepEqual(out, ["src/lib/share-kit.ts"]);
});

test("invite captions: two languages, honest about points only when the link earns them, no link inside", () => {
  assert.deepEqual(K.inviteCaptions(true).map((c) => c.lang), ["tl", "en"]);
  for (const c of K.inviteCaptions(true)) { assert.match(c.text, /points/); assert.doesNotMatch(c.text, /https?:/); }
  for (const c of K.inviteCaptions(false)) assert.doesNotMatch(c.text, /points/);
  assert.equal(K.shareLinkFor("https://x.ph", "fp-00012"), "https://x.ph/join?ref=FP-00012");
  assert.equal(K.shareLinkFor("https://x.ph", "bad code"), "https://x.ph/");
});

test("opened links: only known kinds and codes; no numbers yet is never shown as zero", () => {
  assert.deepEqual(O.readOpen({ k: "invite", r: "fp-00012" }), { kind: "invite", ref: "FP-00012" });
  assert.deepEqual(O.readOpen({ k: "offer", r: "abcDEF2345" }), { kind: "offer", ref: "abcDEF2345" });
  for (const bad of [null, "x", {}, { k: "offer", r: "../../x" }, { k: "invite", r: "abcDEF2345" }, { k: "post", r: "FP-1" }, { k: "offer", r: 5 }]) assert.equal(O.readOpen(bad), null);
  assert.equal(O.opensFor(null, "invite", "FP-1"), null);
  assert.deepEqual(O.opensFor([], "invite", "FP-1"), { all: 0, week: 0 });
  assert.deepEqual(O.opensFor([{ kind: "offer", ref: "a", opens: "7", week_opens: "2" }], "offer", "a"), { all: 7, week: 2 });
});

test("results per link: visits and sales that were taken back don't count; reserved points stay apart", () => {
  const link = { token: "abcdefghij", campaign_id: "c1", created_at: "" };
  const e = (event_type, status, points, campaign_id = "c1") => ({ event_type, status, points, campaign_id });
  const r = L.offerResults(link, [e("share_visit", "counted", 2), e("share_visit", "pending", 2), e("share_visit", "voided", 2), e("share_sale", "pending", 50), e("share_visit", "counted", 5, "c2")], { all: 9, week: 4 });
  assert.deepEqual(r, { opened: 9, week: 4, visited: 2, bought: 1, points: 2, reserved: 52 });
  const none = L.offerResults(link, [], null);
  assert.equal(none.opened, null);
  assert.deepEqual(L.linkTotals({ opened: 3, joined: 2, points: 100 }, [r]), { opened: 12, acted: 5, points: 102 });
  assert.equal(L.linkTotals({ opened: null, joined: 0, points: 0 }, [none]).opened, null);
});

test("an offer is over when ended, paused or from an earlier month in the Philippines", () => {
  const now = new Date("2026-12-31T17:00:00Z"); // already 1 January in Manila
  assert.equal(S.manilaMonth(now), "2027-01");
  assert.equal(S.offerEnded({ status: "active", period: "2027-01" }, now), false);
  assert.equal(S.offerEnded({ status: "active", period: "2026-12" }, now), true);
  assert.equal(S.offerEnded({ status: "paused", period: "2027-01" }, now), true);
});

test("offer links: joining credits the sharer, the preview has a picture, and an ended offer says so", async () => {
  const [open, img, route, join] = await Promise.all(["src/app/s/[token]/open/page.tsx", "src/app/s/[token]/open/opengraph-image.tsx", "src/app/s/[token]/route.ts", "src/app/join/page.tsx"].map(read));
  assert.match(open, /\/join\?\$\{o\.invite \? `ref=/);
  assert.match(open, /Tapos na ang alok na ito/);
  assert.match(open, /<CountOpen kind="offer"/);
  assert.match(img, /pagePhoto\(o\.dest_url\)/);
  assert.doesNotMatch(img, /o\.invite|member_code/, "the picture never says who shared it");
  assert.match(route, /row\.result === "inactive"/);
  assert.match(join, /<CountOpen kind="invite"/);
});

test("counting is private: same site only, no robots, server key only, and nothing about the visitor is stored", async () => {
  const [api, srv, sql] = await Promise.all(["src/app/api/share-open/route.ts", "src/lib/share-opens-server.ts", "supabase/migrations/0082_share_link_opens.sql"].map(read));
  assert.match(api, /sameSite\(/);
  assert.match(srv, /isRobot\(/);
  assert.match(srv, /createHmac\("sha256"/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on function public\.share_open_record\(text, text, uuid, text\) from public, anon, authenticated/);
  const table = sql.slice(sql.indexOf("create table"), sql.indexOf("alter table"));
  assert.doesNotMatch(table, /visitor|ip|agent|email/);
  assert.doesNotMatch(sql, /ecosystem_point_events/, "opens never give points");
  assert.match(await read("src/lib/data-rights-server.ts"), /table: "share_link_opens"/);
});

test("My links reads with the member's own login only", async () => {
  const page = await read("src/app/account/links/page.tsx");
  assert.match(page, /requireUser\("\/account\/links"\)/);
  assert.doesNotMatch(page, /createAdminClient/);
  assert.match(page, /Soon/);
});
