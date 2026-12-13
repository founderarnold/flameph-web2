// Workshop Pilot Phase 3 (10 Dec 2026): public interest and locality counters on /workshops.
// Retries and parallel submissions are tested on a local database with supabase/tests/workshop-interest-parallel-tests.sh.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const cache = new Map();
async function load(p) {
  if (cache.has(p)) return cache.get(p);
  let file = p, src;
  for (const ext of ["", ".ts", ".json"]) { try { src = await read(p + ext); file = p + ext; break; } catch {} }
  let js;
  if (file.endsWith(".json")) js = `export default ${src};`;
  else {
    js = ts.transpileModule(src.replace(/^import "server-only";$/m, ""), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
    for (const m of [...js.matchAll(/from "(@\/[^"]+)"/g)]) js = js.replace(`"${m[1]}"`, `"${await load(m[1].replace("@/", "src/"))}"`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
  cache.set(p, url);
  return url;
}
const W = await import(await load("src/lib/workshops.ts"));

test("zero is shown: a city or region with no verified sign-ups reads 0", () => {
  const counts = [{ city_code: "0402109000", signups: 7 }, { city_code: "1380600000", signups: 2 }, { city_code: "0403405000", signups: 1 }];
  assert.equal(W.cityCount(counts, "0402109000"), 7);
  assert.equal(W.cityCount(counts, "0402118000"), 0, "Silang, nobody yet");
  assert.equal(W.cityCount([], "1380600000"), 0);
  assert.deepEqual(W.regionTotals(counts).map((r) => [r.code, r.signups]), [["1300000000", 2], ["0400000000", 8], ["0300000000", 0]]);
  assert.deepEqual(W.regionTotals([]).map((r) => r.signups), [0, 0, 0], "every pilot region listed, even at 0");
  assert.equal(W.countLine(W.pilotCity("0402118000").label, 0), "Silang, Cavite · 0 signed up for updates");
});

test("the page keeps the workshop list and the host request form, and adds the interest section between them", async () => {
  const page = await read("src/app/workshops/page.tsx");
  const list = page.indexOf("<EventList"), attend = page.indexOf("<WorkshopAttend"), host = page.indexOf('FORMS["workshop-request"]');
  assert.ok(list > 0 && attend > list && host > attend, "list, then I want to attend, then the host form");
  assert.match(page, /id="request"/, "the host form anchor stays");
});

test("the form: region / city (NCR without province), AM / PM / Either, optional date and venue, account email only", async () => {
  const c = await read("src/components/workshops/WorkshopAttend.tsx");
  const picker = await read("src/components/workshops/PilotCityPicker.tsx");
  assert.match(picker, /Not needed for NCR/);
  assert.match(c, /SESSION_PREFS/);
  assert.match(c, /name="date" type="date"/);
  assert.match(c, /name="venue"/);
  assert.match(c, /your account email/);
  assert.doesNotMatch(c, /name="(phone|mobile|email|full_name)"/, "no new contact fields: the account is the contact");
  assert.match(c, /You&apos;ve registered your interest\. No seat is reserved yet\./);
  assert.match(c, /<SubmitButton[^>]*pendingText="Saving…"/, "the button locks while saving, so a double tap sends once");
  assert.match(c, /name="look"/, "anyone can look up the number for one city, 0 included");
});

test("previews and local runs never message real members", async () => {
  const src = (await read("src/lib/workshops-server.ts")).replace(/^import .*$/gm, "");
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const { canMessageMembers } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  assert.equal(canMessageMembers({ VERCEL_ENV: "production", NODE_ENV: "production" }), true);
  assert.equal(canMessageMembers({ VERCEL_ENV: "preview", NODE_ENV: "production" }), false);
  assert.equal(canMessageMembers({ VERCEL_ENV: "development" }), false);
  assert.equal(canMessageMembers({ NODE_ENV: "development" }), false);
  assert.equal(canMessageMembers({ NODE_ENV: "production" }), false, "a local production build needs WORKSHOP_SEND_LOCAL=1");
  const admin = await read("src/app/admin/workshops/actions.ts");
  assert.match(admin, /if \(!canMessageMembers\(\)\) redirect\(`\/admin\/workshops\?err=preview_copy/);
  assert.match(admin, /p_notify: fd\.get\("notify"\) === "on" && canMessageMembers\(\)/);
  assert.ok(W.WORKSHOP_ERRORS.preview_copy);
});

test("0047: one save at a time per member; the rest of the function is unchanged from 0045", async () => {
  const m45 = await read("supabase/migrations/0045_workshop_pilot.sql");
  const m47 = await read("supabase/migrations/0047_workshop_interest_lock.sql");
  const undo = await read("supabase/rollback/0047_workshop_interest_lock_undo.sql");
  const fn = (s) => s.slice(s.indexOf("create or replace function public.workshop_interest_save("), s.indexOf("to authenticated;", s.indexOf("grant execute on function public.workshop_interest_save")));
  assert.match(m47, /pg_advisory_xact_lock\(hashtextextended\('workshop_interest:' \|\| me::text, 0\)\)/);
  const strip = (s) => s.replace(/\n  -- One save at a time[^\n]*\n[^\n]*\n  perform pg_advisory_xact_lock[^\n]*/, "");
  assert.equal(strip(fn(m47)), fn(m45));
  assert.equal(fn(undo), fn(m45), "undo puts back the 0045 function");
  assert.doesNotMatch(m47, /create table|alter table|drop |grant select|insert into public\.(?!workshop_interest|workshop_notices)/i);
});
