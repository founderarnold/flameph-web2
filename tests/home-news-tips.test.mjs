// Signed-in Home (owner, 14 Dec 2026): Negosyo News & Biz Updates with pictures (government, PH business, world),
// Negosyo Smarts (tips, trivia, lessons from global brands), a Message button with inquiry and order starts,
// and an alert strip under the header for new messages, inquiries and updates.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const load = async (p) => import(toUrl(ts.transpileModule((await read(p)).replace(/^import "server-only";$/m, ""), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText));
const N = await load("src/lib/news-feeds.ts");
const T = await load("src/lib/biz-tips.ts");
const M = await load("src/lib/messages.ts");

test("news sources: government (PNA business desk, DOST), PH business and world, each in its tab", () => {
  const groups = new Set(N.NEWS_SOURCES.map((s) => s.group));
  for (const g of ["gov", "news", "global"]) assert.ok(groups.has(g), g);
  assert.equal(N.newsGroup("Philippine News Agency"), "gov");
  assert.equal(N.newsGroup("BBC Business"), "global");
  assert.equal(N.newsGroup("Some old source"), "news");
  for (const s of N.NEWS_SOURCES) {
    assert.match(s.url, /^https:\/\//, s.name);
    if (s.kind === "page") assert.ok(s.link instanceof RegExp, s.name);
  }
});

test("agency tags: acronyms in capitals only, full names too", () => {
  assert.equal(N.agencyOf("DTI chief eyes up to 20% rise in BOI investment approvals"), "DTI");
  assert.equal(N.agencyOf("Bangko Sentral keeps rates steady"), "BSP");
  assert.equal(N.agencyOf("SEC warns public vs investment scam"), "SEC");
  assert.equal(N.agencyOf("Peso closes at 58 vs dollar"), null);
  assert.equal(N.agencyOf("A dot com idea for da best sec"), null);
});

test("a news list page: same-site article links only, no repeats; article title, date and picture from its tags", () => {
  const list = `<a href="/article/dti-opens-new-negosyo-centers">a</a><a href="https://www.pna.gov.ph/article/dti-opens-new-negosyo-centers">b</a>
    <a href="https://evil.example/article/aaaaaaaaaaaa">c</a><a href="/news/business">d</a><a href="/article/psei-up-peso-weakens">e</a>`;
  assert.deepEqual(N.parseListing(list, "https://www.pna.gov.ph/news/business", /\/article\/[a-z0-9-]{8,200}$/), [
    "https://www.pna.gov.ph/article/dti-opens-new-negosyo-centers", "https://www.pna.gov.ph/article/psei-up-peso-weakens"]);
  const now = Date.parse("2026-12-14T15:00:00Z");
  const page = `<head><meta property="og:title" content="DTI opens new Negosyo Centers &amp; more"><meta property="og:image" content="https://pna.gov.ph/_assets/storage/photo-assets/abc.webp">
    <meta property="article:published_time" content="2026-12-14T13:08:44.000000Z"></head>`;
  const h = N.articleHeadline(page, "https://www.pna.gov.ph/article/x", "Philippine News Agency", now);
  assert.equal(h.title, "DTI opens new Negosyo Centers & more");
  assert.equal(h.published_at, "2026-12-14T13:08:44.000Z");
  assert.equal(N.articleImage(page, "https://www.pna.gov.ph/article/x"), "https://pna.gov.ph/_assets/storage/photo-assets/abc.webp");
  assert.equal(N.articleHeadline(page.replace("2026-12-14T13", "2026-10-01T13"), "https://x.ph/a", "X", now), null); // too old
  // Apostrophes inside a double-quoted title are kept.
  assert.equal(N.articleHeadline(`<meta content="Marcos' new MSME plan" property="og:title">`, "https://x.ph/a", "X", now).title, "Marcos' new MSME plan");
});

test("pictures: https photos only, never logos or seals; first photo in the article body when there is no og:image; sharper BBC size", () => {
  assert.equal(N.articleImage(`<meta property="og:image" content="https://site.ph/images/logo.png">`, "https://site.ph/a"), null);
  assert.equal(N.articleImage(`<meta property="og:image" content="javascript:alert(1)">`, "https://site.ph/a"), null);
  assert.equal(N.articleImage(`<img src="/images/masthead.png"><article><img src="/images/seal.png"><img src="/images/2026/drying-facility.jpg"></article>`, "https://www.dost.gov.ph/news/1"),
    "https://www.dost.gov.ph/images/2026/drying-facility.jpg");
  assert.equal(N.articleImage(`<meta property="og:image" content="http://site.ph/uploads/photo.jpg">`, "https://site.ph/a"), "https://site.ph/uploads/photo.jpg");
  assert.equal(N.articleImage(`<meta property="og:image" content="https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/x/live/y.jpg">`, "https://www.bbc.co.uk/news/a"),
    "https://ichef.bbci.co.uk/ace/standard/800/cpsprodpb/x/live/y.jpg");
});

test("news job: reads list pages, warms the picture store, runs every 6 hours; Home streams the news strip", async () => {
  const cron = await read("src/app/api/cron/news/route.ts");
  assert.match(cron, /Bearer \$\{secret\}/);
  assert.match(cron, /readPage\(s\)/);
  assert.match(cron, /newsImages\(/);
  assert.match(await read("vercel.json"), /"\/api\/cron\/news", "schedule": "0 4,10,16,22 \* \* \*"/);
  const img = await read("src/lib/news-images.ts");
  assert.match(img, /unstable_cache/);
  assert.match(img, /AbortSignal\.timeout\(5000\)/);
  const home = await read("src/app/(member)/home/page.tsx");
  assert.match(home, /<Suspense fallback=\{<HomeNewsSkeleton \/>\}>/);
  assert.match(home, /<BizTips start=\{tipOfTheDay\(\)\} \/>/);
  assert.match(home, /<HomeHello /);
  const car = await read("src/components/home/NewsCarousel.tsx");
  assert.match(car, /referrerPolicy="no-referrer"/);
  assert.match(car, /rel="noopener noreferrer"/);
  for (const t of ["Top stories", "Biz updates", "PH business", "World"]) assert.ok(car.includes(t), t);
});

test("Negosyo Smarts: every card has a source, unique id and its kind; trivia has a question; the day picks a card", () => {
  const ids = new Set();
  for (const t of T.BIZ_TIPS) {
    assert.ok(!ids.has(t.id), t.id); ids.add(t.id);
    assert.ok(T.TIP_KINDS[t.kind], t.id);
    assert.ok(t.source.length > 3 && t.body.length > 40, t.id);
    if (t.sourceUrl) assert.match(t.sourceUrl, /^https:\/\//, t.id);
    if (t.kind === "trivia") assert.ok(t.question?.endsWith("?"), t.id);
  }
  for (const k of Object.keys(T.TIP_KINDS)) assert.ok(T.BIZ_TIPS.filter((t) => t.kind === k).length >= 5, k);
  const a = T.tipOfTheDay(Date.parse("2026-12-14T01:00:00Z")), b = T.tipOfTheDay(Date.parse("2026-12-15T01:00:00Z"));
  assert.ok(a >= 0 && a < T.BIZ_TIPS.length && a !== b);
});

test("Message: on every member card, with Ask / Order / Hello starts that the member edits before sending", async () => {
  const card = await read("src/components/shell/MemberCard.tsx");
  assert.match(card, /<form action=\{startConversation\}>/);
  assert.match(card, /name="member_id" value=\{b\.owner_id\}/);
  const act = await read("src/app/account/message-actions.ts");
  assert.match(act, /isTopic\(topic\)/);
  assert.equal(M.isTopic("order"), true);
  assert.equal(M.isTopic("<script>"), false);
  assert.match(M.topicText("order", "Ian Mohametano"), /^Hi Ian! I'd like to order:\n- Item: /);
  assert.match(M.topicText("inquiry", ""), /^Hi there!/);
  const conv = await read("src/app/(member)/messages/[id]/page.tsx");
  assert.match(conv, /startText=\{topic \? topicText\(topic, name\) : undefined\}/); // live chat box (Chat Phase 1)
  assert.match(conv, /orderNote=\{topic === "order" \? NO_MONEY : undefined\}/); // the no-money reminder under an order
});

test("alert strip: under the header for members, live counts from the member's own session, hidden on Messages and Inbox", async () => {
  const header = await read("src/components/Header.tsx");
  assert.match(header, /\{member && <AlertStrip initial=\{\{ unread: member\.unread, inbox: member\.inbox \}\} \/>\}/);
  const strip = await read("src/components/shell/AlertStrip.tsx");
  assert.match(strip, /fetch\("\/api\/me\/alerts", \{ cache: "no-store" \}\)/);
  assert.match(strip, /document\.visibilityState !== "visible"/);
  assert.match(strip, /path\.startsWith\("\/messages"\)/);
  assert.match(strip, /motion-reduce:animate-none/);
  const api = await read("src/app/api/me/alerts/route.ts");
  assert.match(api, /if \(!user\) return NextResponse\.json\(\{ unread: 0, inbox: 0 \}/);
  assert.match(api, /"cache-control": "no-store"/);
  assert.doesNotMatch(api, /createAdminClient/);
});
