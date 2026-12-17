// Community Reach Phase 1 (0054, owner master prompt 17 Dec 2026): the registry of official communities, the admin
// screens and the one total. The database rules are tested in supabase/tests/0054-database-tests.sql (local copy only).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = async (p) => (await readFile(new URL(`../${p}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");
async function load(p) {
  const js = ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
}
const C = await load("src/lib/communities.ts");
const sql = await read("supabase/migrations/0054_social_communities.sql");

test("only https addresses on the platform's own website are accepted", () => {
  assert.equal(C.checkUrl("facebook", "https://www.facebook.com/groups/kafame").ok, true);
  assert.equal(C.checkUrl("facebook", "https://m.facebook.com/groups/kafame").ok, true);
  assert.equal(C.checkUrl("facebook", "http://www.facebook.com/groups/kafame").ok, false);
  assert.equal(C.checkUrl("facebook", "https://facebook.com.evil.example/groups/x").ok, false);
  assert.equal(C.checkUrl("facebook", "https://evil.example/facebook.com").ok, false);
  assert.equal(C.checkUrl("youtube", "https://www.youtube.com/@flamephtv").ok, true);
  assert.equal(C.checkUrl("youtube", "https://www.facebook.com/x").ok, false);
  assert.equal(C.checkUrl("telegram", "https://t.me/flameph").ok, true);
  assert.equal(C.checkUrl("other", "javascript:alert(1)").ok, false);
  assert.equal(C.checkUrl("other", "https://kumu.ph/flame").ok, true);
  assert.equal(C.checkUrl("facebook", "https://www.facebook.com/groups/a b").ok, false);
});

test("the same group typed differently is one community (same key as the database)", () => {
  const k = C.urlKey("https://www.facebook.com/groups/kafame");
  for (const u of ["https://m.facebook.com/groups/kafame/", "https://facebook.com/groups/KaFame?ref=share", "https://web.facebook.com/groups/kafame#about"])
    assert.equal(C.urlKey(u), k, u);
  assert.match(sql, /create unique index if not exists social_communities_url_key on public\.social_communities \(url_key\)/);
});

test("counts are whole numbers; rounded figures are typed in full", () => {
  assert.equal(C.parseCount("12,345"), 12345);
  assert.equal(C.parseCount("12 345"), 12345);
  assert.equal(C.parseCount("0"), 0);
  for (const bad of ["-5", "12K", "1.5", "", "abc", "1234567890"]) assert.equal(C.parseCount(bad), null, bad);
});

test("Join for groups, Follow for pages, Subscribe for YouTube", () => {
  assert.equal(C.defaultCta("facebook", "group"), "Join");
  assert.equal(C.defaultCta("facebook", "page"), "Follow");
  assert.equal(C.defaultCta("youtube", "channel"), "Subscribe");
  assert.equal(C.defaultCta("tiktok", "account"), "Follow");
  assert.equal(C.defaultCta("viber", "community"), "Join");
  assert.equal(C.ctaOf({ platform: "facebook", kind: "group", cta_label: "Sumali" }), "Sumali");
  assert.equal(C.defaultMetric("facebook", "group"), "members");
  assert.equal(C.defaultMetric("facebook", "page"), "followers");
  assert.equal(C.defaultMetric("youtube", "channel"), "subscribers");
});

test("freshness follows the owner's rule: 14 days current, 45 days stale", () => {
  const now = Date.parse("2026-12-17T00:00:00Z");
  const ago = (d) => new Date(now - d * 86_400_000).toISOString();
  assert.equal(C.freshnessOf(null, 14, 45, now), "awaiting");
  assert.equal(C.freshnessOf(ago(3), 14, 45, now), "current");
  assert.equal(C.freshnessOf(ago(20), 14, 45, now), "update_recommended");
  assert.equal(C.freshnessOf(ago(60), 14, 45, now), "stale");
  assert.match(sql, /'\{"fresh_days": 14, "stale_days": 45\}'/);
});

test("database: row level security on, nothing for visitors, the total is server-only", () => {
  assert.match(sql, /alter table public\.social_communities enable row level security;\nrevoke all on public\.social_communities from anon, authenticated;/);
  assert.match(sql, /alter table public\.social_community_counts enable row level security;\nrevoke all on public\.social_community_counts from anon, authenticated;/);
  assert.match(sql, /revoke all on function public\.community_reach_summary\(\) from public, anon, authenticated;\ngrant execute on function public\.community_reach_summary\(\) to service_role;/);
  assert.match(sql, /before update or delete on public\.social_community_counts/);
  for (const f of ["community_admin_list", "community_save", "community_set_status", "community_record_counts", "community_history"])
    assert.match(sql, new RegExp(`function public\\.${f}\\([^)]*\\)[\\s\\S]*?perform public\\.community_guard\\(\\)`), f);
  assert.match(sql, /if not public\.is_admin\(\) then raise exception 'not_allowed'/);
});

test("the owner's 33 starting links go in as hidden drafts", () => {
  const links = [...sql.matchAll(/^    '(https:\/\/www\.facebook\.com\/[^']+)'/gm)].map((m) => m[1]);
  assert.equal(links.length, 33);
  assert.equal(new Set(links.map(C.urlKey)).size, 33);
  for (const u of links) assert.equal(C.checkUrl("facebook", u).ok, true, u);
  assert.match(sql, /'draft',\n\s+'From the owner''s starting list/);
});

test("admin pages are admins only; public pages read only the summary (Phase 2), never the tables", async () => {
  for (const p of ["page.tsx", "new/page.tsx", "[id]/page.tsx", "update/page.tsx", "actions.ts"])
    assert.match(await read(`src/app/admin/communities/${p}`), /adminContext\(\[("super_admin", "admin"|\.\.\.ADMIN)\]\)/, p);
  for (const p of ["src/app/page.tsx", "src/app/impact/page.tsx", "src/components/StatsStrip.tsx", "src/app/(member)/home/page.tsx"])
    assert.doesNotMatch(await read(p), /social_communit|community_admin_list|community_history/, p);
  const actions = await read("src/app/admin/communities/actions.ts");
  assert.match(actions, /revalidateTag\("stats"\)/);
  assert.match(actions, /ctx\.audit\(/);
});

test("Copy Link button: says Copied only after a real copy, then goes back after about 5 seconds", async () => {
  const src = await read("src/components/community/CopyCommunityLink.tsx");
  assert.match(src, /Copy Link to Paste to Browser/);
  assert.match(src, /✓ Copied\. Ready to Paste to Browser/);
  assert.match(src, /Unable to copy automatically\. Please select and copy the link below\./);
  assert.match(src, /setState\(ok \? "copied" : "failed"\)/);
  assert.match(src, /setTimeout\(\(\) => setState\("idle"\), 5000\)/);
  assert.match(src, /role="status" aria-live="polite"/);
  const card = await read("src/components/community/CommunityCard.tsx");
  assert.match(await read("src/components/community/JoinLink.tsx"), /target="_blank" rel="noopener noreferrer"/);
});
