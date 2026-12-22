// Signed-in Home like Facebook's (owner, 16 Dec 2026): one light theme (no dark mode on iPhones and Safari), a phone
// header with the menu button, "FLAME PH", Create, Search and Messages, "What's on your mind?" with a photo button,
// Stories, NegosyoDepot and MarketplacePH bottom tabs, ecosystem updates, FLAME PH videos and the MSME of the Day.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const transpile = (src) => ts.transpileModule(src.replace(/^import "server-only";$/m, ""), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const load = async (p) => import(toUrl(transpile(await read(p))));
const shell = await load("src/lib/member-shell.ts");
const eco = await load("src/lib/ecosystem.ts");
const rot = await load("src/lib/msme-of-the-day.ts");
// flameph-videos imports next/cache; only its parser is tested here.
const videosSrc = (await read("src/lib/flameph-videos.ts")).replace(/^import \{ unstable_cache \} from "next\/cache";$/m, "const unstable_cache = (f) => f;");
const V = await import(toUrl(transpile(videosSrc)));

test("one light theme for every phone and browser", async () => {
  const css = await read("src/app/globals.css");
  assert.doesNotMatch(css, /prefers-color-scheme/);
  assert.match(css, /color-scheme: light/);
  const layout = await read("src/app/layout.tsx");
  assert.match(layout, /themeColor: "#ffffff",\s*colorScheme: "light",/);
  assert.doesNotMatch(layout, /#0e121a/);
});

test("phone header for members: menu button, FLAME PH, then Create before Search, then Messages", async () => {
  const h = await read("src/components/Header.tsx");
  const menu = h.indexOf("<HeaderMenuButton"), home = h.indexOf("<HomeButton"), create = h.indexOf("<HeaderCreateButton />"), search = h.indexOf("<SiteSearch"), msgs = h.indexOf('data-shell="messages"');
  assert.ok(menu > 0 && menu < home && home < create && create < search && search < msgs, "order: menu, FLAME PH, Create, Search, Messages");
  // The alert strip under the header stays (14 Dec 2026).
  assert.match(h, /<AlertStrip initial=/);
  const b = await read("src/components/shell/HeaderPhoneButtons.tsx");
  assert.match(b, /<MobileMenu lang=\{lang\} signedIn member=\{member\}/);
  assert.match(b, /<CreateSheet trigger=/);
  assert.match(b, /className="md:hidden"/);
  assert.match(await read("src/components/shell/HomeButton.tsx"), /<span>FLAME PH<\/span>/);
});

test("bottom tabs: NegosyoDepot and MarketplacePH replace Inbox and Menu, through the /go screen", () => {
  assert.deepEqual(shell.TABS.map((t) => t.label), ["NegosyoDepot", "MarketplacePH", "Create", "Workspace", "Home"]);
  assert.equal(shell.NEGOSYODEPOT_TAB, eco.goHref("negosyodepot", "/"));
  assert.equal(shell.MARKETPLACEPH_TAB, eco.goHref("marketplaceph", "/my/listings", "to open your storefront"));
  assert.equal(eco.ecoTarget("marketplaceph", "/my/listings", true), "https://www.marketplaceph.com/auth/flame/start?next=%2Fmy%2Flistings");
  assert.equal(eco.ecoTarget("negosyodepot", "/"), "https://www.negosyodepot.com/");
  // Visitors keep their bar and its Menu tab.
  assert.deepEqual(shell.VISITOR_TABS.map((t) => t.label), ["Home", "Explore", "Join Free", "Free Tools", "Menu"]);
});

test("Home order: composer, stories, greeting … ecosystem, videos, MSME of the Day, then Members to connect with", async () => {
  const p = await read("src/app/(member)/home/page.tsx");
  const at = (s) => { const i = p.indexOf(s); assert.ok(i > 0, s); return i; };
  const order = ["<HomeComposer", "<HomeStories", "<HomeHello", "<HomeNews", "<EcosystemUpdates", "<HomeVideos", "<MsmeOfTheDay", 'id="feed-suggested"', 'id="feed-stream-h"'];
  for (let i = 1; i < order.length; i++) assert.ok(at(order[i - 1]) < at(order[i]), `${order[i - 1]} before ${order[i]}`);
  // Only one "What's on your mind?" box now: the old one inside the feed is gone.
  assert.doesNotMatch(p, /Share an update, a question or an offer/);
  const c = await read("src/components/home/HomeComposer.tsx");
  assert.match(c, /What&apos;s your next move\?/); // owner wording, 18 Dec 2026
  assert.match(c, /href="\/new-post#post-photos"/);
  assert.match(await read("src/components/feed/MediaPicker.tsx"), /id="post-photos"/);
});

test("stories are members' photo and video posts (no new table); Create story opens New Post's photos", async () => {
  const s = await read("src/lib/stories-server.ts");
  assert.match(s, /from\("feed_posts"\)/);
  assert.match(s, /\.eq\("status", "published"\)/);
  assert.match(await read("src/lib/stories.ts"), /opts\.hide\?\.has\(r\.author_id\)/, "muted or blocked members are left out");
  // A tap opens the stories full screen (22 Dec 2026), not the post.
  const row = await read("src/components/stories/StoriesRow.tsx");
  assert.match(row, /href=\{storyHref\(g\.items\[0\]\.postId\)\}/);
  assert.match(row, /Create story/);
  assert.match(row, /href="\/new-post\?story=1#post-photos"/);
});

test("ecosystem section: four sites, tips and flagship programs, all existing pictures and pages", async () => {
  const H = await load("src/lib/home-ecosystem.ts").catch(() => null);
  const src = await read("src/lib/home-ecosystem.ts");
  for (const name of ["FLAMEPH.org", "MarketplacePH.com", "NegosyoDepot.com", "ManagersPizza.com"]) assert.ok(src.includes(name), name);
  for (const img of src.matchAll(/image: "([^"]+)"/g)) await access(new URL(`../public${img[1]}`, import.meta.url));
  if (H) assert.ok(H.HOW_TO_TIPS.length >= 6 && H.FLAGSHIP_PROGRAMS.length >= 3);
});

test("videos: newest FLAME PH TV videos from YouTube's feed, Facebook reels link, an empty answer kept too", async () => {
  const xml = `<feed><entry><yt:videoId>abcdefghijk</yt:videoId><title>Negosyo &amp; Tips</title><published>2026-12-01T00:00:00+00:00</published></entry>
    <entry><yt:videoId>bad</yt:videoId><title>x</title></entry></feed>`;
  assert.deepEqual(V.parseChannelFeed(xml), [{ id: "abcdefghijk", title: "Negosyo & Tips", published: "2026-12-01T00:00:00+00:00" }]);
  assert.equal(V.YOUTUBE_CHANNEL, "https://www.youtube.com/@flamephtv");
  assert.match(V.FACEBOOK_REELS, /^https:\/\/www\.facebook\.com\/federationofmsmes/);
  // An empty answer is kept too, so a slow or refusing YouTube never delays Home on every visit (16 Dec 2026).
  const src = await read("src/lib/flameph-videos.ts");
  assert.match(src, /try \{ return await load\(\); \} catch \{ return \[\]; \}/);
  assert.match(src, /AbortSignal\.timeout\(3000\)/);
});

test("MSME of the Day changes every 8 hours (12 AM, 8 AM, 4 PM Manila) and gives every business a turn", () => {
  const H8 = 8 * 3600 * 1000;
  // 8 AM Manila = 00:00 UTC: a new turn starts exactly then.
  const eightAm = Date.UTC(2026, 11, 17, 0, 0, 0);
  assert.notEqual(rot.slotOf(eightAm - 1), rot.slotOf(eightAm));
  assert.equal(rot.slotOf(eightAm), rot.slotOf(eightAm + H8 - 1));
  const items = Array.from({ length: 10 }, (_, i) => i);
  const seen = new Set();
  for (let s = 0; s < 10; s++) for (const x of rot.pickForSlot(items, s, 3)) seen.add(x);
  assert.equal(seen.size, 10);
  assert.notDeepEqual(rot.pickForSlot(items, 1, 3), rot.pickForSlot(items, 2, 3));
  assert.deepEqual(rot.pickForSlot([1, 2], 5, 7), [1, 2]); // fewer businesses than places: all of them
  assert.deepEqual(rot.pickForSlot([], 5, 7), []);
  assert.equal(rot.nextChangeLabel(eightAm), "Changes in 8 hours");
  assert.equal(rot.nextChangeLabel(eightAm + H8 - 30 * 60000), "Changes in 30 minutes");
});

test("MSME of the Day: approved public listings only, opens the mini-website or the directory page", async () => {
  const m = await read("src/components/home/MsmeOfTheDay.tsx");
  assert.match(m, /PUBLIC_BUSINESS_FILTERS/);
  assert.match(m, /slug \? minisiteUrl\(slug\) : `\/members\/\$\{encodeURIComponent\(b\.slug\)\}`/);
  assert.doesNotMatch(m, /phone|email|mobile/i, "no contact details");
});

test("a dropped connection while a page loads reloads it by itself (at most twice a minute)", async () => {
  const N = await load("src/lib/network-error.ts");
  for (const m of ["TypeError: network error", "TypeError: Error in input stream", "TypeError: Failed to fetch", "TypeError: Load failed", "ChunkLoadError: Loading chunk 12 failed."]) assert.ok(N.isNetworkError(new Error(m)), m);
  for (const m of ["TypeError: Cannot read properties of undefined (reading 'map')", "Error: boom"]) assert.ok(!N.isNetworkError(new Error(m)), m);
  const skew = new TypeError("e[o] is not a function");
  skew.stack = "TypeError: e[o] is not a function\n    at r (https://www.flameph.org/_next/static/chunks/webpack-b5a68b71ffcc35e0.js:1:127)\n    at 1234 (x.js:1:1)";
  assert.ok(N.isNetworkError(skew), "a page from before an update can't find the old version's pieces: reload it");
  const own = new TypeError("x.map is not a function");
  own.stack = "TypeError: x.map is not a function\n    at Page (https://www.flameph.org/_next/static/chunks/app/page-1.js:1:5)";
  assert.ok(!N.isNetworkError(own), "a real bug inside a page is still shown, not reloaded");
  const mem = new Map(); const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(N.mayAutoReload(store, "/home", 1000), true);
  assert.equal(N.mayAutoReload(store, "/home", 2000), true);
  assert.equal(N.mayAutoReload(store, "/home", 3000), false, "third reload in a minute is refused");
  assert.equal(N.mayAutoReload(store, "/home", 62000), true, "allowed again a minute later");
  assert.equal(N.mayAutoReload(null, "/home"), false);
  const e = await read("src/app/error.tsx");
  assert.match(e, /if \(navigator\.onLine\) \{ reload\(\); return; \}/);
  assert.match(e, /window\.addEventListener\("online", reload, \{ once: true \}\)/);
  assert.match(e, /reportError\(error\)/, "still reported to Admin > Release");
});

test("the member's own picture in the post box and Create story: profile photo, else business logo, else a business photo", async () => {
  const p = await read("src/app/(member)/home/page.tsx");
  assert.match(p, /for \(const v of \[profile\?\.avatar_path, profile\?\.avatar_url, business\?\.logo_url, photos\[0\]\]\)/);
  assert.match(p, /avatar: myPicture\(p, biz\)/);
  assert.match(await read("src/components/home/HomeComposer.tsx"), /<Avatar name=\{name \|\| "Me"\} src=\{avatar\}/);
  assert.match(await read("src/components/stories/StoriesRow.tsx"), /me\.avatar/);
});

test("error reports say where in the code the error happened", async () => {
  assert.match(await read("src/components/SiteMonitor.tsx"), /\$\{err\.name\}: \$\{err\.message\}\$\{where\(err\)\}/);
});
