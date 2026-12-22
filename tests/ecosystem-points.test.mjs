// 0059: NegosyoDepot reports point events; FLAME PH stays the only points balance. The database rules are tested on a
// local copy with supabase/tests/0059-database-tests.sql; this file checks the event rules, levels, the endpoints'
// safety and the migration.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = async (p) => toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const P = await import(await js("src/lib/ecosystem-points.ts"));
const events = await read("src/app/api/ecosystem/point-events/route.ts");
const points = await read("src/app/api/ecosystem/points/route.ts");
const sql = await read("supabase/migrations/0059_ecosystem_points.sql");
const undo = await read("supabase/rollback/0059_ecosystem_points_undo.sql");
const rewards = await read("src/app/account/rewards/page.tsx");
const strip = (s) => s.replace(/--.*$/gm, "");

const SUB = "11111111-1111-4111-8111-111111111111";

test("a good earn event and a void pass", () => {
  const e = P.cleanPointEvent({ key: "nd:pt:deal:rq:abc:buyer", sub: SUB, type: "deal_confirmed", source: "rqa:abc" });
  assert.deepEqual(e, { ok: true, key: "nd:pt:deal:rq:abc:buyer", sub: SUB, type: "deal_confirmed", source: "rqa:abc", void: false });
  const v = P.cleanPointEvent({ key: "nd:pt:deal:rq:abc:buyer", sub: SUB, void: true });
  assert.equal(v.ok && v.void, true);
});

test("bad events are refused: key, member code, type, source, the invite bonus", () => {
  const good = { key: "nd:pt:first:abc", sub: SUB, type: "first_listing_approved", source: "L1" };
  assert.equal(P.cleanPointEvent({ ...good, key: "short" }).reason, "key");
  assert.equal(P.cleanPointEvent({ ...good, key: "has spaces in it" }).reason, "key");
  assert.equal(P.cleanPointEvent({ ...good, key: "invite:" + SUB }).reason, "key");
  assert.equal(P.cleanPointEvent({ ...good, sub: "nope" }).reason, "sub");
  assert.equal(P.cleanPointEvent({ ...good, type: "made_up" }).reason, "type");
  assert.equal(P.cleanPointEvent({ ...good, type: "referral_first_listing" }).reason, "type");
  assert.equal(P.cleanPointEvent({ ...good, source: "" }).reason, "source");
  assert.equal(P.cleanPointEvent(null).reason, "shape");
});

test("points and caps match the database rules", () => {
  const body = strip(sql);
  for (const [type, r] of Object.entries(P.SITE_POINTS)) assert.match(body, new RegExp(`'${type}' then ${r.points}\\b`), type);
  assert.match(body, /\+ w > 100/);
  assert.match(body, /\+ w > 400/);
  assert.match(body, />= 10 then/);
  assert.deepEqual(P.SITE_POINT_CAPS, { day: 100, month: 400 });
});

test("levels go by points earned and say how far the next one is", () => {
  assert.deepEqual(P.pointLevel(0), { name: "Bronze", step: 1, of: 6, next: "Silver", toNext: 50, min: 0, nextMin: 50 });
  assert.equal(P.pointLevel(49).name, "Bronze");
  assert.equal(P.pointLevel(50).name, "Silver");
  assert.equal(P.pointLevel(100).name, "Gold");
  assert.equal(P.pointLevel(299).toNext, 1);
  assert.deepEqual(P.pointLevel(5000), { name: "Black Diamond", step: 6, of: 6, next: null, toNext: 0, min: 1500, nextMin: null });
  assert.equal(P.pointLevel(-5).name, "Bronze");
});

test("event endpoint: signed single-use call, allowed sites, limits, switch, active members, log", () => {
  assert.match(events, /readSiteCall\(admin, req, "point-event"\)/);
  assert.match(events, /POINT_SOURCES\.includes\(call\.client\)/);
  assert.match(events, /checkRateLimit\(req, "ecosystem_api"/);
  assert.match(events, /slice\(0, 10\)/);
  assert.match(events, /switchOn\(admin, "points"\)/);
  assert.match(events, /status !== "active"/);
  assert.match(events, /"point_event"/);
  assert.match(events, /ecosystem_point_void/);
  assert.doesNotMatch(events, /Access-Control-Allow-Origin/);
});

test("points endpoint: only the member's own balance, level, member code and links", () => {
  assert.match(points, /readSiteCall\(admin, req, "points"\)/);
  assert.match(points, /validSub\(sub\)/);
  assert.match(points, /member_points_raw/);
  assert.match(points, /"points_check"/);
  assert.match(points, /\/join\?ref=\$\{code\}/);
  assert.match(points, /\/account\/rewards/);
  assert.doesNotMatch(points, /email|full_name|phone/);
});

test("migration: additive, RLS on, server-only functions, member_points still for the member only", () => {
  const body = strip(sql);
  assert.doesNotMatch(body, /\bdrop table\b|\bdelete from\b|\btruncate\b/i);
  assert.match(body, /enable row level security/);
  assert.match(body, /revoke all on function public\.ecosystem_point_event\(text, text, uuid, text, text\) from public, anon, authenticated/);
  assert.match(body, /revoke all on function public\.member_points_raw\(uuid\) from public, anon, authenticated/);
  assert.match(body, /where uid = auth\.uid\(\) or public\.is_admin\(\)/);
  assert.match(body, /status = 'counted'/);
  assert.match(body, /'point_event', 'points_check'/);
  assert.match(undo, /'\{"points": false\}'/);
  assert.doesNotMatch(strip(undo), /drop table/i);
});

test("Rewards shows the level and NegosyoDepot points", () => {
  assert.match(rewards, /pointLevel\(total\)/);
  assert.match(rewards, /NegosyoDepot activity/);
  assert.match(rewards, /ecosystem_point_events/);
});

test("one points system: gem and metal level names, four sites listed", () => {
  assert.deepEqual(P.POINT_LEVELS.map((l) => l.name), ["Bronze", "Silver", "Gold", "Platinum", "Diamond", "Black Diamond"]);
  assert.deepEqual(P.POINT_LEVELS.map((l) => l.min), [0, 50, 100, 300, 750, 1500]);
  // Never the paid membership tier names.
  for (const l of P.POINT_LEVELS) assert.doesNotMatch(l.name, /apprentice|starter|micro|neo|pro\b|champion/i);
  assert.deepEqual(P.ECOSYSTEM_SITES.map((s) => s.name), ["FLAME PH", "NegosyoDepot", "MarketplacePH", "Manager's Pizza"]);
});
