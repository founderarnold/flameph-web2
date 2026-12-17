// Community Reach Phase 3 (0055): Join and Copy Link presses, numbers only. Database rules: supabase/tests/0055-database-tests.sql.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
async function load(p) {
  const js = ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
}
const C = await load("src/lib/communities.ts");
const sql = await read("supabase/migrations/0055_community_clicks.sql");

test("only a well-formed press from a known page is read", () => {
  const id = "0b0b0b0b-1111-4222-8333-444455556666";
  assert.deepEqual(C.readClick({ i: id, p: "home", k: "join" }), { id, place: "home", kind: "join" });
  assert.deepEqual(C.readClick({ i: id.toUpperCase(), p: "impact", k: "copy" }), { id, place: "impact", kind: "copy" });
  for (const bad of [null, "x", { i: "nope", p: "home", k: "join" }, { i: id, p: "admin", k: "join" }, { i: id, p: "home", k: "view" }, { i: id, p: "home" }])
    assert.equal(C.readClick(bad), null, JSON.stringify(bad));
});

test("database: numbers only, server key only, admins read, shown communities only, guard reused", async () => {
  assert.match(sql, /alter table public\.social_community_clicks_daily enable row level security;/);
  assert.match(sql, /revoke all on public\.social_community_clicks_daily from anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.community_click_record\(uuid, text, text, text\) to service_role;/);
  assert.match(sql, /revoke all on function public\.community_click_record\(uuid, text, text, text\) from public, anon, authenticated;/);
  assert.match(sql, /revoke all on function public\.community_click_report\(int\) from public, anon;/);
  assert.match(sql, /c\.status = 'active' and c\.public_ok/);
  assert.match(sql, /insert into public\.ad_metric_seen/);
  assert.match(sql, /perform public\.community_guard\(\);/);
  assert.doesNotMatch(sql, /\b(ip|user_agent|email|phone|cookie)\b\s+(text|inet)/i);
  const undo = await read("supabase/rollback/0055_community_clicks_undo.sql");
  assert.match(undo, /drop table if exists public\.social_community_clicks_daily;/);
});

test("the page counts Join and a REAL copy only, same site, never waits, no cookie", async () => {
  const track = await read("src/components/community/track.ts");
  assert.match(track, /sendBeacon\?\.\("\/api\/communities\/c"/);
  assert.match(track, /credentials: "omit"/);
  const copy = await read("src/components/community/CopyCommunityLink.tsx");
  assert.match(copy, /if \(ok\) \{ timer\.current = window\.setTimeout\(\(\) => setState\("idle"\), 5000\); sendCommunityClick\(track, "copy"\); \}/);
  const join = await read("src/components/community/JoinLink.tsx");
  assert.match(join, /onClick=\{\(\) => sendCommunityClick\(track, "join"\)\}/);
  const route = await read("src/app/api/communities/c/route.ts");
  assert.match(route, /sameSite\(h\.get\("origin"\), h\.get\("host"\), h\.get\("sec-fetch-site"\)\)/);
  assert.match(route, /status: 204/);
  const srv = await read("src/lib/community-clicks-server.ts");
  assert.match(srv, /isRobot\(/);
  assert.match(srv, /createHmac\("sha256", key\)/);
  for (const [p, place] of [["src/components/community/HomeCommunities.tsx", "home"], ["src/app/impact/page.tsx", "impact"]])
    assert.match(await read(p), new RegExp(`place(="|: ")${place}"`), p);
});

test("community cards never push the page wider than a phone (long names and links wrap)", async () => {
  const grid = await readFile(new URL("../src/components/community/CommunityReach.tsx", import.meta.url), "utf8");
  const card = await readFile(new URL("../src/components/community/CommunityCard.tsx", import.meta.url), "utf8");
  assert.match(grid, /<li key=\{c\.id\} className="min-w-0">/);
  assert.match(card, /<h3 className="[^"]*\[overflow-wrap:anywhere\]/);
});
