// Community Reach Phase 4 (owner GO 17 Dec 2026): search, filters and sorting on /impact, a richer member Home section,
// and registered-member figures kept apart from the total community reach.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const js = (src) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const communitiesUrl = url(js(await read("src/lib/communities.ts")));
const D = await import(url(js(await read("src/lib/community-directory.ts")).replace('"@/lib/communities"', JSON.stringify(communitiesUrl))));

const base = { platform_name: null, description: null, region: null, province: null, city: null, featured: false };
const items = [
  { ...base, id: "a", name: "Pizza Business Owners", platform: "facebook", kind: "group", scope: "national", count: 65791, verified_at: "2026-12-17T18:00:00Z", created_at: "2026-12-17T10:00:00Z", featured: true },
  { ...base, id: "b", name: "Tune Kapampangan", platform: "facebook", kind: "page", scope: "regional", region: "Region III (Central Luzon)", count: 858000, verified_at: "2026-12-17T19:00:00Z", created_at: "2026-12-17T12:00:00Z" },
  { ...base, id: "c", name: "bakery owners", platform: "facebook", kind: "group", scope: "provincial", province: "Pangasinan", count: 36500, verified_at: "2026-12-16T19:00:00Z", created_at: "2026-12-17T11:00:00Z" },
  { ...base, id: "d", name: "Awaiting count", platform: "youtube", kind: "channel", scope: "national", count: null, verified_at: null, created_at: "2026-12-17T13:00:00Z" },
];
const ids = (l) => l.map((c) => c.id).join("");

test("sorting: featured keeps the database order; largest, smallest, name, recently checked, newest", () => {
  assert.equal(ids(D.pick(items, {})), "abcd");
  assert.equal(ids(D.pick(items, { sort: "largest" })), "bacd", "no count goes last");
  assert.equal(ids(D.pick(items, { sort: "smallest" })), "cabd", "no count goes last");
  assert.equal(ids(D.pick(items, { sort: "name" })), "dcab", "A to Z, capitals ignored");
  assert.equal(ids(D.pick(items, { sort: "checked" })), "bacd");
  assert.equal(ids(D.pick(items, { sort: "newest" })), "dbca");
  assert.equal(ids(items), "abcd", "the original list is not changed");
});

test("filters: search words, type (platform + kind) and area combine", () => {
  assert.equal(ids(D.pick(items, { text: "PIZZA" })), "a");
  assert.equal(ids(D.pick(items, { text: "central luzon" })), "b", "search also looks at the area");
  assert.equal(ids(D.pick(items, { type: "facebook:group" })), "ac");
  assert.equal(ids(D.pick(items, { area: "Nationwide" })), "ad");
  assert.equal(ids(D.pick(items, { type: "facebook:group", area: "Pangasinan" })), "c");
  assert.equal(D.typeLabel(items[1]), "Facebook pages");
  assert.equal(D.typeLabel({ platform: "other", platform_name: "Kumu", kind: "group" }), "Kumu groups");
  assert.equal(D.areaOf({ scope: "city", city: "", province: "Pampanga" }), "Pampanga", "blank city falls back to the province");
});

test("the filters only appear on a long list; the /impact cards are still drawn on the server", async () => {
  assert.equal(D.FILTER_FROM, 12);
  const dir = await read("src/components/community/CommunityDirectory.tsx");
  assert.match(dir, /^"use client";/);
  assert.match(dir, /if \(items\.length < FILTER_FROM\) return grid\(items\);/);
  assert.match(dir, /role="status" aria-live="polite"/);
  assert.doesNotMatch(dir, /fetch\(|supabase/i, "filtering happens in the browser, nothing extra is loaded");
  const impact = await read("src/app/impact/page.tsx");
  assert.match(impact, /<CommunityDirectory items=\{items\} cards=\{Object\.fromEntries\(items\.map\(\(c\) => \[c\.id, <CommunityCard key=\{c\.id\} c=\{c\} audience="public" track=\{\{ id: c\.id, place: "impact" \}\} change=\{changes\[c\.id\]\} \/>\]\)\)\} \/>/);
});

test("registered-member figures are labelled apart from the total community reach", async () => {
  const impact = await read("src/app/impact/page.tsx");
  const order = ['id="reach"', 'id="reach-by-platform"', 'id="communities"', 'id="members"', "Registered member growth by week", "Where our registered members live"];
  const at = order.map((t) => impact.indexOf(t));
  at.forEach((i, n) => assert.ok(i > 0, order[n]));
  assert.deepEqual([...at].sort((a, b) => a - b), at, "total reach first, then FLAMEPH.org-only figures");
  assert.match(impact, /Facebook group and page members are not included\./);
  assert.doesNotMatch(impact, /"Provinces reached"|"Member growth by week"/);
  const strip = await read("src/components/StatsStrip.tsx");
  assert.match(strip, /On FLAMEPH\.org \(registered members only\)/);
});

test("member Home section: big total, where it comes from, facts, biggest communities, join and invite", async () => {
  const h = await read("src/components/community/HomeReach.tsx");
  assert.match(h, /if \(!reachIsShown\(reach\)\) return null;/);
  for (const t of ['data-reach="showcase"', "FLAME PH Community Reach", "Where the reach comes from", "Official communities", "Biggest community", "Local communities", "Registered on FLAMEPH.org", "Our biggest communities", 'href="/impact#communities"', 'href="/account/rewards"', "<ReachNote"])
    assert.ok(h.includes(t), t);
  assert.match(h, /POINTS\.referral/, "invite points come from the one points table, not a typed number");
  assert.match(h, /track=\{\{ id: c\.id, place: "home" \}\}/, "Join presses are counted like the homepage cards");
  assert.doesNotMatch(h, /you included/, "doesn't claim the reader joined this month");
});

const H = await import(url(js(await read("src/lib/reach-history.ts"))));

test("growth by week: latest count per community up to each week's end (Manila weeks), only today's communities", () => {
  assert.equal(H.weekOf("2026-12-17T20:00:00Z"), "2026-12-14", "Thursday night");
  assert.equal(H.weekOf("2026-12-20T16:30:00Z"), "2026-12-21", "Monday 00:30 in Manila is the next week");
  const rows = [
    { community_id: "a", count: 100, observed_at: "2026-12-17T10:00:00Z" },
    { community_id: "b", count: 50, observed_at: "2026-12-17T11:00:00Z" },
    { community_id: "x", count: 999, observed_at: "2026-12-17T11:00:00Z" },
    { community_id: "a", count: 120, observed_at: "2026-12-30T10:00:00Z" },
    { community_id: "c", count: 10, observed_at: "2027-01-05T10:00:00Z" },
  ];
  const w = H.reachByWeek(rows, new Set(["a", "b", "c"]), Date.parse("2027-01-06T00:00:00Z"));
  assert.deepEqual(w, [
    { week: "2026-12-14", total: 150, communities: 2 },
    { week: "2026-12-21", total: 150, communities: 2 },
    { week: "2026-12-28", total: 170, communities: 2 },
    { week: "2027-01-04", total: 180, communities: 3 },
  ]);
  assert.deepEqual(H.reachByWeek([], new Set(["a"])), []);
  assert.equal(H.WEEKS_NEEDED, 4);
});

test("growth chart: waits for enough weeks, server key only on the server, cleared with the total", async () => {
  const srv = await read("src/lib/communities-server.ts");
  assert.match(srv, /^import "server-only";/);
  assert.match(srv, /unstable_cache\(callHistory, \["community-reach-history"\], \{ revalidate: 300, tags: \["stats"\] \}\)/);
  assert.match(srv, /select\("id, community_id, count, observed_at"\)/, "counts and dates only: no evidence pictures or notes");
  const c = await read("src/components/community/CommunityReach.tsx");
  assert.match(c, /if \(counted\.length < WEEKS_NEEDED\)/);
  const impact = await read("src/app/impact/page.tsx");
  assert.match(impact, /shown \? await Promise\.all\(\[getReachHistory\(shown\), getCountChanges\(\)\]\)/);
});

test("growth chart starts once at least half of today's communities had a count", async () => {
  const c = await read("src/components/community/CommunityReach.tsx");
  assert.match(c, /const from = weeks\.findIndex\(\(w\) => w\.communities > 0 && w\.communities \* 2 >= now\);/);
});
