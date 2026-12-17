// Community Reach Phase 2 (owner GO 17 Dec 2026): the public total on the homepage, /impact and member Home, plus the
// "Join Our Growing FLAME PH Communities" cards. No database change: everything reads community_reach_summary() (0054).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = async (p) => (await readFile(new URL(`../${p}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");

test("public pages use the cached summary, cleared by the admins' saves (tag stats), and fail to nothing", async () => {
  const srv = await read("src/lib/communities-server.ts");
  assert.match(srv, /unstable_cache\(callSummary, \["community-reach-summary"\], \{ revalidate: 300, tags: \["stats"\] \}\)/);
  assert.match(srv, /export const reachIsShown = \(r: ReachSummary \| null\): r is ReachSummary => !!r && r\.communities_in_total > 0;/);
  assert.match(srv, /return null;\n\}/);
  for (const p of ["src/components/StatsStrip.tsx", "src/app/impact/page.tsx", "src/components/community/HomeCommunities.tsx", "src/components/community/HomeReach.tsx"]) {
    const src = await read(p);
    assert.match(src, /getReach\(\)/, p);
    assert.match(src, /reachIsShown\(reach\)/, p);
    assert.doesNotMatch(src, /loadReachSummary|createAdminClient/, p);
  }
});

test("blocks are placed where the plan says and existing sections stay", async () => {
  const home = await read("src/app/page.tsx");
  assert.match(home, /<StatsStrip \/>\n      <HomeCommunities \/>/);
  const strip = await read("src/components/StatsStrip.tsx");
  assert.match(strip, /Live sa database, hindi hula/);
  assert.ok(strip.indexOf("<ReachBanner") < strip.indexOf("<dl"), "reach card sits above the 4 live cards");
  const impact = await read("src/app/impact/page.tsx");
  for (const t of ["Registered member growth by week", "Where our registered members live", "Member stories", 'id="reach-by-platform"', 'id="communities"']) assert.ok(impact.includes(t), t);
  const member = await read("src/app/(member)/home/page.tsx");
  assert.match(member, /\{showExtras && <BizTips start=\{tipOfTheDay\(\)\} \/>\}\n\n      \{showExtras && <HomeReach \/>\}/);
});

test("honest wording: total reach, not unique people; older counts are said; approximate says about", async () => {
  const src = await read("src/components/community/CommunityReach.tsx");
  assert.match(src, /One person can be in more than one community, so this is total reach, not unique people\./);
  assert.match(src, /older than \{r\.fresh_days\} days/);
  assert.match(src, /r\.approximate && <span className="text-2xl sm:text-3xl">about <\/span>/);
  assert.match(src, /items\.slice\(0, max\)/);
  const card = await read("src/components/community/CommunityCard.tsx");
  assert.match(card, /audience === "admin"/);
  assert.match(card, /Count coming soon/);
  assert.match(card, /older count/);
});

test("counted but not approved communities are explained, and admins can show them on the website in one step", async () => {
  const overview = await read("src/app/admin/communities/page.tsx");
  assert.match(overview, /Why the website total hasn&apos;t changed/);
  assert.match(overview, /c\.status === "active" && c\.count != null && !c\.public_ok/);
  const update = await read("src/app/admin/communities/update/page.tsx");
  assert.match(update, /name=\{`public_\$\{c\.id\}`\} defaultChecked=\{c\.public_ok\}/);
  assert.match(update, /name=\{`was_public_\$\{c\.id\}`\}/);
  const actions = await read("src/app/admin/communities/actions.ts");
  assert.match(actions, /export async function showAllCounted\(\)/);
  assert.match(actions, /adminContext\(\[\.\.\.ADMIN\]\);\n  const \{ data, error \} = await ctx\.supabase\.rpc\("community_admin_list"\);/);
  assert.match(actions, /ctx\.audit\("community_show_on_website"/);
  assert.match(actions, /p_status: "active"/);
});
