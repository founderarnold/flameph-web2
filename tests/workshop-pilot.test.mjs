// Workshop Pilot (owner GO 10 Dec 2026): "I want to attend", verified counts per city, 15 by hand / automatic past 25,
// sessions with seats and waitlist, register needs an account, chapter leaders on their own chapter only.
// The database rules themselves are tested on a local copy with supabase/tests/0045-database-tests.sql.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = async (p) => (await readFile(new URL(`../${p}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");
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
const F = await import(await load("src/lib/forms.ts"));
const P = await import(await load("src/lib/notification-prefs.ts"));
const sql = await read("supabase/migrations/0045_workshop_pilot.sql");
const undo = await read("supabase/rollback/0045_workshop_pilot_undo.sql");

test("every city and municipality of NCR, CALABARZON and Central Luzon is offered; NCR needs no province", () => {
  const by = (r) => W.PILOT_CITIES.filter((c) => c.region === r).length;
  assert.equal(by("1300000000"), 17);
  assert.equal(by("0400000000"), 142);
  assert.equal(by("0300000000"), 130);
  assert.equal(W.PILOT_CITIES.length, 289);
  assert.equal(new Set(W.PILOT_CITIES.map((c) => c.code)).size, 289, "same-named towns are told apart by code");
  assert.equal(W.pilotCity("0402109000").label, "Imus City, Cavite");
  assert.equal(W.pilotCity("1380600000").province, "Metro Manila");
  assert.deepEqual(W.provincesInRegion("1300000000"), ["Metro Manila"]);
  assert.equal(W.countLine("Imus City, Cavite", 32), "Imus City, Cavite · 32 signed up for updates");
});

test("defaults: pilot off, review at 25, by hand from 15", () => {
  assert.deepEqual([W.DEFAULT_PILOT.enabled, W.DEFAULT_PILOT.review_threshold, W.DEFAULT_PILOT.manual_min], [false, 25, 15]);
  assert.match(sql, /'enabled', false, 'review_threshold', 25, 'manual_min', 15/);
  assert.equal(W.pilotSettings({ enabled: true }).review_threshold, 25);
});

test("visitors sign up first and come back to the same event, ready to finish registering", () => {
  const l = W.signUpToRegister("/workshops", "e1");
  assert.equal(l.join, `/join?next=${encodeURIComponent("/workshops?register=e1#event-e1")}`);
  assert.equal(l.login, `/login?next=${encodeURIComponent("/workshops?register=e1#event-e1")}`);
  assert.equal(W.signUpToRegister("/chapters/ncr?x=1", "e2").join, `/join?next=${encodeURIComponent("/chapters/ncr?x=1&register=e2#event-e2")}`);
  assert.equal(F.FORMS["event-registration"].membersOnly, true, "the old visitor form is closed too");
});

test("event cards: no visitor form any more; members press once for a seat or the waitlist", async () => {
  const seat = await read("src/components/EventSeat.tsx");
  const list = await read("src/components/EventList.tsx");
  assert.doesNotMatch(list, /SubmissionForm|EventRegister/);
  assert.match(seat, /signUpToRegister\(path, event\.id\)/);
  assert.match(seat, /Finish registering/);
  assert.match(seat, /Join the waitlist/);
  for (const p of ["src/app/workshops/page.tsx", "src/app/trainings-webinars/page.tsx", "src/app/expos-summits/page.tsx", "src/app/chapters/[region]/page.tsx"]) {
    assert.match(await read(p), /<EventList [^>]*path=/, `${p} passes its own address`);
  }
  const submit = await read("src/app/api/submit/route.ts");
  assert.match(submit, /rpc\("event_take_seat"/);
  assert.doesNotMatch(submit, /from\("event_registrations"\)\.insert/);
});

test("database: row level security on the new tables, counts and recipients never expose people", () => {
  assert.match(sql, /alter table public\.workshop_interest enable row level security/);
  assert.match(sql, /alter table public\.workshop_notices enable row level security/);
  assert.match(sql, /revoke all on public\.workshop_interest from anon, authenticated;\ngrant select on public\.workshop_interest to authenticated;/);
  assert.match(sql, /create policy workshop_interest_own on public\.workshop_interest for select to authenticated using \(user_id = auth\.uid\(\)\)/);
  assert.match(sql, /revoke all on public\.workshop_notices from anon, authenticated;/);
  assert.match(sql, /returns table \(city_code text, city text, province text, region_code text, signups int\)/, "public counts: numbers only");
  assert.match(sql, /grant execute on function public\.workshop_notice_recipients\(bigint\) to service_role;/);
  assert.match(sql, /revoke all on function public\.workshop_notice_recipients\(bigint\) from public, anon, authenticated;/);
  assert.match(sql, /unique \(user_id, program_key, city_code\)/);
  assert.match(sql, /create unique index if not exists workshop_notices_auto_once/);
  assert.match(sql, /create unique index if not exists event_registrations_one_live/);
  assert.match(sql, /from public\.events where id = p_event for update/, "seat taking locks the event: no overbooking");
  // Verified = active account + confirmed email, in every count.
  assert.ok((sql.match(/p\.status = 'active' and \(p\.email_verified_at is not null or u\.email_confirmed_at is not null\)/g) ?? []).length >= 5);
});

test("chapter leaders: own chapter only, in the database and in the admin console", async () => {
  assert.match(sql, /drop policy if exists events_staff_all on public\.events;/);
  assert.match(sql, /create policy events_leader_update on public\.events for update\s+using \(chapter_id in \(select public\.my_chapter_ids\(\)\)\) with check \(chapter_id in \(select public\.my_chapter_ids\(\)\)\)/);
  assert.doesNotMatch(sql, /events_leader_delete/);
  assert.match(sql, /raise exception 'location_locked'/);
  const actions = await read("src/app/admin/actions.ts");
  assert.match(actions, /const chapterId = existing \? existing\.chapter_id : ctx\.chapterIds\[0\];/, "an existing event without a chapter is not taken over");
  assert.match(actions, /for \(const k of \["region", "province", "city", "city_code"\]\) delete row\[k\]/);
  const edit = await read("src/app/admin/content/[table]/[id]/page.tsx");
  assert.match(edit, /if \(onlyChapterLeader && id !== "new" && !\(table === "chapters"/);
  // Coordinator actions run with the coordinator's own sign-in, so the database applies the chapter scope.
  const wa = await read("src/app/admin/workshops/actions.ts");
  assert.match(wa, /ctx\.supabase\.rpc\("workshop_notify_manual"/);
  assert.match(wa, /ctx\.supabase\.rpc\("workshop_open_session"/);
  assert.doesNotMatch(wa, /ctx\.db\.rpc/);
});

test("notices: a Workshops and events choice in Settings, sent through notify()", async () => {
  assert.ok(P.NOTIFY_KEYS.includes("workshops"));
  assert.equal(P.DEFAULT_PREFS.workshops_email, true);
  assert.match(sql, /check \(kind in \('message', 'lead', 'quote', 'request', 'notice', 'record', 'workshop'\)\)/);
  const server = await read("src/lib/workshops-server.ts");
  assert.match(server, /notify\(id, "workshops"/);
  assert.match(server, /No seat is reserved yet/);
  const member = await read("src/app/workshops/actions.ts");
  assert.match(member, /res\?\.auto_notice/);
});

test("undo file reverses every addition and restores the old rules", () => {
  for (const name of ["workshop_interest", "workshop_notices"]) assert.match(undo, new RegExp(`drop table if exists public\\.${name};`));
  for (const fn of ["workshop_interest_save", "workshop_counts", "workshop_demand", "workshop_open_session", "event_take_seat", "event_cancel_seat", "workshop_covers"]) assert.match(undo, new RegExp(`drop function if exists public\\.${fn}\\(`));
  assert.match(undo, /create policy events_staff_all on public\.events for all using \(public\.is_staff\(\)\)/);
  assert.match(undo, /create policy chapters_staff_all on public\.chapters for all using \(public\.is_staff\(\)\)/);
  assert.match(undo, /delete from public\.settings where key = 'workshop_pilot';/);
});
