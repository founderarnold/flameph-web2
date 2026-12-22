// Shared stories (0060, owner 20 Dec 2026): when posting on flameph.org a member may tick "Also show on" NegosyoDepot,
// MarketplacePH and Manager's Pizza. Those sites read the stories from /api/ecosystem/stories. Also checks the new
// NegosyoDepot logo files that flameph.org shows (ecosystem cards, /go screen, phone menu and member tabs).
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const load = async (p) => import(toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText));
const S = await load("src/lib/shared-stories.ts");

test("only the three other sites can be picked, in a fixed order", () => {
  assert.deepEqual(S.SHARE_SITE_KEYS, ["negosyodepot", "marketplaceph", "managerspizza"]);
  assert.deepEqual(S.cleanShareSites(["managerspizza", "evilsite", "negosyodepot", "negosyodepot", 5]), ["negosyodepot", "managerspizza"]);
  assert.equal(S.isShareSite("flameph"), false);
  assert.equal(S.createStoryHref("marketplaceph"), "https://www.flameph.org/new-post?share=marketplaceph&story=1#post-photos");
});

test("captions are one short line without links", () => {
  assert.equal(S.storyCaption("New flavor!\n\nSee https://example.com/x now"), "New flavor! See now");
  const long = S.storyCaption("word ".repeat(80));
  assert.ok(long.length <= S.CAPTION_MAX && long.endsWith("…"));
  assert.equal(S.storyCaption(null), "");
});

test("each site's stories answer only that site's own addresses (CORS)", () => {
  assert.equal(S.allowedOrigin("negosyodepot", "https://www.negosyodepot.com"), "https://www.negosyodepot.com");
  assert.equal(S.allowedOrigin("negosyodepot", "https://www.marketplaceph.com"), null);
  assert.equal(S.allowedOrigin("managerspizza", null), null);
});

test("the stories endpoint sends only what a story needs, from opted-in published posts", async () => {
  const r = await read("src/app/api/ecosystem/stories/route.ts");
  assert.match(r, /\.eq\("status", "published"\)\.contains\("share_sites", \[site\]\)/);
  assert.match(r, /who\.get\(id\)\?\.status !== "active"/);
  assert.match(r, /switchOn\(admin, "stories"\)/);
  assert.match(r, /s-maxage=120/);
  assert.doesNotMatch(r, /select\("[^"]*(email|member_type|phone)/);
  assert.doesNotMatch(r, /author_id: /);
  assert.doesNotMatch(r, /key: g\.key/, "never the member id");
  // Public and cached: the sign-in check is skipped for it.
  assert.match(await read("src/middleware.ts"), /path === "\/api\/ecosystem\/stories"\) return response/);
});

test("the composer asks, explains who sees it, and is off unless ticked", async () => {
  const c = await read("src/components/feed/Composer.tsx");
  assert.match(c, /Also show on other FLAME PH sites/);
  assert.match(c, /Anyone visiting those sites can see it/);
  assert.match(c, /name="share_sites"/);
  assert.match(c, /const canShare = !group && audience === "members";/);
  const a = await read("src/app/account/feed-actions.ts");
  assert.match(a, /audience !== "members"\) \|\| isGroupSlug\(groupSlug\) \? \[\]/);
  assert.match(a, /\/share_sites\/\.test\(error\.message\)/, "posting still works before the 0060 update");
  assert.match(a, /rpc\("set_post_share_sites"/);
  const page = await read("src/app/(member)/new-post/page.tsx");
  assert.match(page, /share=\{share\}/);
  assert.match(await read("src/app/(member)/posts/[id]/page.tsx"), /Stop showing on other sites/);
});

test("database update 0060 is additive, with an undo and local tests", async () => {
  const m = await read("supabase/migrations/0060_shared_stories.sql");
  assert.match(m, /add column if not exists share_sites text\[\] not null default '\{\}'/);
  assert.match(m, /array\['negosyodepot', 'marketplaceph', 'managerspizza'\]/);
  assert.match(m, /coalesce\(new\.audience, 'members'\) <> 'members' or new\.group_id is not null/);
  assert.match(m, /where id = p_post and author_id = me/);
  assert.match(m, /revoke all on function public\.set_post_share_sites\(uuid, text\[\]\) from public, anon/);
  assert.doesNotMatch(m, /\bdelete from\b|\bdrop table\b/i);
  await stat(new URL("../supabase/rollback/0060_shared_stories_undo.sql", import.meta.url));
  await stat(new URL("../supabase/tests/0060-database-tests.sql", import.meta.url));
});

test("flameph.org shows the new NegosyoDepot logo (same file names)", async () => {
  const logo = await stat(new URL("../public/ecosystem/negosyodepot-logo.png", import.meta.url));
  const icon = await stat(new URL("../public/ecosystem/icons/negosyodepot.webp", import.meta.url));
  assert.ok(logo.size < 400_000 && icon.size < 10_000, "small files");
  assert.match(await read("src/lib/mobile-menu.ts"), /logo: "\/ecosystem\/icons\/negosyodepot\.webp"/);
  assert.match(await read("src/app/go/[app]/page.tsx"), /negosyodepot: "\/ecosystem\/negosyodepot-logo\.png"/);
});
