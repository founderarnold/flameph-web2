// Sponsors, kiosks and ad placements (Phase 2 plan): switches are off by default, odd values stay off, the app list and
// the database list of placements match, and the migration keeps to the privacy and safety rules.
// The database rules themselves are tested on a local copy with supabase/tests/0046-database-tests.sql.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const src = await read("src/lib/sponsor-flags.ts");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const F = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
const sql = await read("supabase/migrations/0046_sponsor_campaigns.sql");
const undo = await read("supabase/rollback/0046_sponsor_campaigns_undo.sql");

test("every switch is off by default and when the row is missing", () => {
  const f = F.sponsorFlags(undefined);
  for (const k of Object.keys(F.SPONSOR_SWITCHES)) assert.equal(f[k], false, k);
  for (const k of F.AD_PLACEMENT_KEYS) assert.equal(f.placements[k], false, k);
  assert.deepEqual(F.sponsorFlags(null), F.DEFAULT_SPONSOR_FLAGS);
});

test("only a real true turns a switch on", () => {
  const f = F.sponsorFlags({ sponsor_onboarding: "true", kiosks: 1, campaigns: true, placements: { home_sponsor_spotlight: true, chapter_locality: "yes", nonsense: true } });
  assert.equal(f.sponsor_onboarding, false);
  assert.equal(f.kiosks, false);
  assert.equal(f.campaigns, true);
  assert.equal(F.placementOn(f, "home_sponsor_spotlight"), true);
  assert.equal(F.placementOn(f, "chapter_locality"), false);
  assert.equal("nonsense" in f.placements, false);
});

test("the attendee pilot keeps its own 0045 switch and is listed first", () => {
  const list = F.allPilotSwitches({ enabled: true }, {});
  assert.equal(list[0].key, "workshop_pilot.enabled");
  assert.equal(list[0].on, true);
  assert.equal(list.filter((s) => s.on).length, 1);
  assert.equal(list.length, 1 + Object.keys(F.SPONSOR_SWITCHES).length + F.AD_PLACEMENT_KEYS.length);
});

test("the migration's settings row and placement list match the app", () => {
  for (const k of F.AD_PLACEMENT_KEYS) {
    assert.match(sql, new RegExp(`'${k}', false`), `settings row has ${k} off`);
    assert.match(sql, new RegExp(`array\\[[^\\]]*'${k}'`), `ad_placement_keys() lists ${k}`);
  }
  // "notices" came in Phase 5 (no migration needed): a switch missing from the row is off, in the app and in sponsor_flag().
  for (const k of Object.keys(F.SPONSOR_SWITCHES).filter((k) => k !== "notices")) assert.match(sql, new RegExp(`'${k}', false`), `settings row has ${k} off`);
  assert.equal(F.sponsorFlags({}).notices, false);
  assert.doesNotMatch(sql, /'(sponsor_onboarding|kiosks|campaigns|reports|public_feed)', true/);
});

test("additive only: no existing table is altered, no existing rule dropped, no row deleted", () => {
  assert.doesNotMatch(sql, /alter table public\.(events|businesses|profiles|settings|event_registrations|chapters|roles)\b/i);
  assert.doesNotMatch(sql, /drop table|drop column|drop function/i);
  for (const m of sql.matchAll(/drop policy if exists (\w+) on public\.(\w+)/g)) {
    assert.ok(/^(sponsor_|ad_|event_kiosks)/.test(m[2]), `only new tables' rules are (re)created: ${m[2]}`);
  }
  assert.doesNotMatch(sql, /\bdelete from public\.(?!ad_metric_seen|ad_campaign_placements)/i);
  assert.doesNotMatch(sql, /\btruncate\b/i);
});

test("every new table has row level security and no visitor access", () => {
  const tables = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
  assert.ok(tables.length >= 8);
  for (const t of tables) {
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), `${t} has RLS`);
    assert.match(sql, new RegExp(`revoke all on public\\.${t} from anon, authenticated`), `${t} closed to visitors`);
  }
});

test("public outputs carry no contacts; counting is server only; paid ads never become sponsors", () => {
  const cards = sql.slice(sql.indexOf("function public.ad_cards"), sql.indexOf("function public.event_sponsor_numbers"));
  const returns = cards.slice(0, cards.indexOf("language sql"));
  assert.doesNotMatch(returns, /contact|phone|email|owner_id|applicant/);
  assert.match(sql, /grant execute on function public\.ad_metric_record\(uuid, text, text, text\) to service_role;/);
  assert.match(sql, /revoke all on function public\.ad_metric_record\(uuid, text, text, text\) from public, anon, authenticated;/);
  assert.match(sql, /kind = 'paid_ad' and application_id is null/);
  assert.match(sql, /p_placement <> 'event_meet_sponsors' or \(c\.kind = 'workshop_sponsor'/);
});

test("rollback turns switches off first and never drops tables that hold rows", () => {
  assert.ok(undo.indexOf("update public.settings") < undo.indexOf("drop table"));
  assert.match(undo, /if n > 0 then/);
  assert.match(undo, /tables are KEPT/);
});
