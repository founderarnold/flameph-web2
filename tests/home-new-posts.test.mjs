// Home order and story quick replies (owner, 22 Dec 2026): the newest posts (the member's own included) right under the
// "My FLAME PH" hero, Discover FLAME PH just before the Ecosystem Updates, "What's new in FLAME PH" notes inside the
// Ecosystem Updates, and story quick replies that answer at once and are not lost when the viewer moves on.
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = async (p, swap = {}) => {
  let out = ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [from, to] of Object.entries(swap)) out = out.replaceAll(`"${from}"`, `"${to}"`);
  return toUrl(out);
};
const eco = await js("src/lib/ecosystem.ts");
const W = await import(await js("src/lib/whats-new.ts", { "./ecosystem": eco }));

test("Home: new posts come right after the hero and before Level up; the feed below skips them", async () => {
  const home = await read("src/app/(member)/home/page.tsx");
  const at = (s) => { const i = home.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at("<HomeHello") < at('data-home="new-posts"') && at('data-home="new-posts"') < at("<LevelUp"));
  assert.match(home, /const NEW_POSTS = 3;/);
  assert.match(home, /page\.posts\.slice\(0, NEW_POSTS\)/);
  assert.match(home, /mergeFeed\(page\.posts\.filter\(\(x\) => !onTop\.has\(x\.id\)\), cards\)/);
  // Not on older pages or with a filter on (the feed is already at the top there).
  assert.match(home, /const topPosts = firstPage && !filters\.industry && !filters\.chapter && !filters\.following \?/);
  assert.match(home, /href="#feed-stream"/);
});

test("Home: Discover FLAME PH sits right before the Ecosystem Updates", async () => {
  const home = await read("src/app/(member)/home/page.tsx");
  const d = home.indexOf("<DiscoverFlame"), e = home.indexOf("<EcosystemUpdates");
  assert.ok(d > 0 && e > d);
  assert.doesNotMatch(home.slice(d, e), /<(HomeNews|BizTips|HomeReach|LevelUp)/);
  assert.equal(home.split("<DiscoverFlame").length, 2, "Discover shows once");
});

test("What's new: newest first, fresh for 14 days, every note complete with a real link", async () => {
  const list = W.whatsNewList();
  assert.ok(list.length >= 10);
  for (let n = 1; n < list.length; n++) assert.ok(list[n - 1].date >= list[n].date, "newest first");
  const ids = new Set();
  for (const u of list) {
    assert.ok(!ids.has(u.id), `unique ${u.id}`); ids.add(u.id);
    assert.match(u.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(u.site in W.SITES, u.id);
    assert.ok(u.title.length > 5 && u.body.length > 20 && u.cta, u.id);
    assert.ok(u.href.startsWith("/") || u.href.startsWith("https://"), u.id);
    // No peso amounts or speed promises in update notes.
    assert.doesNotMatch(`${u.title} ${u.body}`, /₱|PHP|\d+% faster|encrypt/i, u.id);
  }
  const at = Date.parse("2026-12-23T09:00:00+08:00");
  assert.equal(W.isFresh("2026-12-22", at), true);
  assert.equal(W.isFresh("2026-12-01", at), false);
  assert.match(W.updateDay("2026-12-22"), /Dec 22, 2026|22 Dec 2026/);
});

test("What's new: internal links are pages that exist", async () => {
  const exists = async (p) => { try { await stat(new URL(`../${p}`, import.meta.url)); return true; } catch { return false; } };
  const pages = { "/home": "src/app/(member)/home/page.tsx", "/messages": "src/app/(member)/messages/page.tsx", "/friends": "src/app/(member)/friends/page.tsx",
    "/account": "src/app/account/page.tsx", "/account/rewards": "src/app/account/rewards/page.tsx", "/new-post": "src/app/(member)/new-post/page.tsx", "/go/negosyodepot": "src/app/go/[app]/page.tsx" };
  for (const u of W.WHATS_NEW) {
    if (!u.href.startsWith("/")) continue;
    const path = u.href.split(/[?#]/)[0];
    assert.ok(pages[path], `known page ${path}`);
    assert.ok(await exists(pages[path]), pages[path]);
  }
  const updates = await read("src/components/home/EcosystemUpdates.tsx");
  assert.ok(updates.indexOf("<WhatsNew />") < updates.indexOf('id="eco-apps"'), "What's new first in the Ecosystem Updates");
  const card = await read("src/components/home/WhatsNew.tsx");
  assert.match(card, /min-h-12/); // 48px taps
});

test("story quick replies: instant feedback, one at a time, kept across members, no page rebuild", async () => {
  const v = await read("src/lib/story-viewer.js");
  assert.match(v, /chip\.textContent = "Sending\\u2026"/);
  assert.match(v, /chip\.textContent = "\\u2713 Sent"/);
  assert.match(v, /if \(S\.sending\) return;/);
  assert.match(v, /setPaused\("sending", true\)/);
  assert.match(v, /S\.footKind === "other" && !S\.sending && box0 && !box0\.value/);
  assert.match(v, /min-height:48px;padding:8px 16px;touch-action:manipulation/);
  const a = await read("src/app/account/message-actions.ts");
  const fn = a.slice(a.indexOf("export async function replyToStory"));
  assert.doesNotMatch(fn.slice(0, fn.indexOf("\n}\n")), /revalidatePath\(/);
});
