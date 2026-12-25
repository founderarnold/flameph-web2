// Community Reach Phase 5 (owner "proceed to next phase", 17 Dec 2026): up/down since last check, homepage teaser,
// editable count ages, Taglish copy hint. No database change.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = async (p) => (await readFile(new URL(`../${p}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");
const js = (src) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const H = await import(url(js(await read("src/lib/reach-history.ts"))));
const C = await import(url(js(await read("src/lib/communities.ts"))));

test("up or down since last check: the last two saved counts, in date order", () => {
  const rows = [
    { community_id: "a", count: 120, observed_at: "2026-12-30T00:00:00Z" },
    { community_id: "a", count: 100, observed_at: "2026-12-01T00:00:00Z" },
    { community_id: "a", count: 90, observed_at: "2026-11-01T00:00:00Z" },
    { community_id: "b", count: 50, observed_at: "2026-12-01T00:00:00Z" },
    { community_id: "c", count: 40, observed_at: "2026-12-01T00:00:00Z" },
    { community_id: "c", count: 35, observed_at: "2026-12-15T00:00:00Z" },
  ];
  assert.deepEqual(H.changesSinceLastCheck(rows), { a: 20, c: -5 }, "b has only one count: nothing shown");
});

test("cards show the change to visitors only, and only when there is one", async () => {
  const card = await read("src/components/community/CommunityCard.tsx");
  assert.match(card, /\{audience === "public" && counted && change \? <ChangeNote change=\{change\} \/> : null\}/);
  assert.match(card, /since last check/);
  for (const p of ["src/components/community/HomeCommunities.tsx", "src/app/impact/page.tsx", "src/components/community/HomeReach.tsx"])
    assert.match(await read(p), /getCountChanges\(\)/, p);
});

test("homepage teaser: inside Quick look (right below the hero), hidden until a community counts, links to the live numbers", async () => {
  const hc = await read("src/components/community/HomeCommunities.tsx");
  assert.match(hc, /export async function HomeReachTeaser\(\) \{\n  const r = await getReach\(\);\n  if \(!reachIsShown\(r\)\) return null;/);
  assert.match(hc, /href="#stats-h"/);
  const ql = await read("src/components/QuickLook.tsx");
  assert.ok(ql.indexOf("<HomeReachTeaser />") > ql.indexOf('id="quick-look"') && ql.indexOf("<HomeReachTeaser />") < ql.indexOf('id="quick-look-h"'));
  assert.match(await read("src/components/StatsStrip.tsx"), /<h2 id="stats-h" className="scroll-mt-24/);
});

test("count ages: whole days, current at least 1, stale at most 365 and bigger than current", () => {
  const fd = (a, b) => ({ get: (k) => (k === "fresh_days" ? a : b) });
  assert.deepEqual(C.readFreshness(fd("14", "45")), { fresh_days: 14, stale_days: 45 });
  for (const [a, b] of [["0", "45"], ["14", "14"], ["20", "10"], ["14", "400"], ["1.5", "45"], ["", "45"], ["x", "45"]]) assert.equal(C.readFreshness(fd(a, b)), null, `${a}/${b}`);
});

test("count ages are saved by admins only, keep the rest of the setting, are logged and clear the cache", async () => {
  const a = await read("src/app/admin/communities/actions.ts");
  const fn = a.slice(a.indexOf("export async function saveCommunityFreshness"));
  assert.match(fn, /adminContext\(\[\.\.\.ADMIN\]\)/);
  assert.match(fn, /\.\.\.\(\(before\?\.value as Record<string, unknown>\) \?\? \{\}\), \.\.\.next/);
  assert.match(fn, /ctx\.audit\("community_freshness_update"/);
  assert.match(fn, /revalidateTag\("stats"\)/);
  assert.match(await read("src/app/admin/settings/page.tsx"), /<form action=\{saveCommunityFreshness\} id="community-freshness"/);
});

test("Copy Link carries the Taglish hint on public cards", async () => {
  const c = await read("src/components/community/CopyCommunityLink.tsx");
  assert.match(c, /\{track && state !== "failed" && <p lang="fil"[^>]*>I-paste sa browser kung hindi bumukas ang link\.<\/p>\}/);
});
