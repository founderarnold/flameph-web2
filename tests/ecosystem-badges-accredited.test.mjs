// 0057: the badge answer says whether a member is a FLAME PH accredited partner, and in which roles. The database
// rules are tested on a local copy with supabase/tests/0057-database-tests.sql (10 checks); this file checks the
// migration's safety, the API mapping and that members are told (consent 3 and the privacy notice).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const sql = await read("supabase/migrations/0057_ecosystem_badges_accredited.sql");
const undo = await read("supabase/rollback/0057_ecosystem_badges_accredited_undo.sql");
const api = await read("src/app/api/ecosystem/badges/route.ts");
const strip = (s) => s.replace(/--.*$/gm, "");

test("0057 only re-creates the badge function: no tables dropped, no data deleted", () => {
  const code = strip(sql);
  assert.doesNotMatch(code, /drop table|delete from|truncate|alter table/i);
  assert.match(code, /^begin;[\s\S]*commit;\s*$/m);
  assert.match(code, /returns table \(sub uuid, shown boolean, verified boolean, badge_level text, counted int, categories jsonb, member_since text,\s*accredited boolean, partner_roles text\[\]\)/);
});

test("0057 keeps every 0025 rule and the server-only grant", () => {
  const code = strip(sql);
  for (const rule of ["'switch_off'", "'not_active'", "has_consent(l.user_id, 'ecosystem_badge')", "has_consent(l.user_id, 'records')", "interval '3 months'", "'no_counted_records'", "> 50 then raise exception 'too_many'", "p_client = 'flameph' then raise exception 'bad_client'"]) assert.ok(code.includes(rule), rule);
  assert.match(code, /revoke all on function public\.ecosystem_badges\(text, uuid\[\]\) from public, anon, authenticated;/);
  assert.match(code, /grant execute on function public\.ecosystem_badges\(text, uuid\[\]\) to service_role;/);
});

test("only an accredited (not suspended) partner_profiles row counts; hidden badges send no partner fields", () => {
  const code = strip(sql);
  assert.match(code, /from public\.partner_profiles pp where pp\.user_id = l\.user_id and pp\.status = 'accredited'/);
  assert.match(code, /accredited := roles_now is not null; partner_roles := coalesce\(roles_now, '\{\}'\);/);
  assert.match(code, /'hidden', why\);[\s\S]*accredited := null; partner_roles := null;/);
  assert.match(code, /array\['verified', 'badge_level', 'counted', 'categories', 'member_since', 'accredited', 'partner_roles'\], 'shown'/);
});

test("the undo puts back the 0025 shape exactly", async () => {
  const old = await read("supabase/migrations/0025_ecosystem_sso_badges.sql");
  const body = (s) => s.slice(s.indexOf("function public.ecosystem_badges(p_client"), s.indexOf("grant execute on function public.ecosystem_badges"));
  assert.equal(body(undo), body(old));
  assert.match(undo, /drop function if exists public\.ecosystem_badges\(text, uuid\[\]\);/);
});

test("API: accredited only when the database says exactly true; roles limited to the three partner roles", () => {
  assert.match(api, /accredited: r\.accredited === true/);
  assert.match(api, /PARTNER_ROLES = new Set\(\["supplier", "service_provider", "toll_manufacturer"\]\)/);
  assert.match(api, /: \{ sub: r\.sub, shown: false \}/);
});

test("members are told: consent 3 and the privacy notice name accredited partner status", async () => {
  const policy = await read("src/lib/policy.ts");
  assert.match(policy, /whether I am a FLAME PH accredited partner \(and in which roles\) with marketplaceph\.com and negosyodepot\.com/);
  assert.match(policy, /kung FLAME PH accredited partner ako \(at sa anong role\)/);
  assert.match(await read("src/app/legal/privacy/page.tsx"), /whether you are a FLAME PH accredited partner and in which roles/);
});
