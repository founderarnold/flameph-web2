// Workshop Pilot Phase 4 (10-11 Dec 2026): coordinator view by scope, seat offers from the waitlist, reschedules kept in
// sync (page, calendar file, reminders, change notice). The database rules are tested on a local copy with
// supabase/tests/0048-database-tests.sql and supabase/tests/workshop-seats-parallel-tests.sh.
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

const ev = {
  id: "44444444-0000-0000-0000-000000000003", slug: "workshop-imus-2027-01-09-ab12", title: "Sugpuin ang Kahirapan Workshop: Imus",
  starts_at: "2027-01-09T01:00:00.000Z", ends_at: "2027-01-09T04:00:00.000Z", venue: "Imus City Hall, Session Hall; 2nd floor", city: "City of Imus",
  province: "Cavite", description: "Bring a notebook.\nA phone helps.", status: "scheduled", schedule_version: 0, updated_at: "2026-12-10T10:00:00.000Z",
};

test("separate totals for the coordinator view, offers kept apart from confirmed seats", () => {
  const t = W.demandTotals([
    { signups: 26, am: 10, pm: 9, either: 7, confirmed: 18, offered: 2, waitlisted: 5, needing_seat: 8, flagged: true },
    { signups: 4, am: 1, pm: 1, either: 2, confirmed: 0, offered: 0, waitlisted: 0, needing_seat: 4, flagged: false },
  ]);
  assert.deepEqual(t, { cities: 2, signups: 30, am: 11, pm: 10, either: 9, confirmed: 18, offered: 2, waitlisted: 5, needing_seat: 12, flagged: 1 });
  assert.equal(W.demandTotals([]).signups, 0, "zero shown, not blank");
});

test("scope line: national, region, province (Metro Manila), city, none", () => {
  assert.equal(W.scopeLine([{ level: "national", label: "x" }]), "National: every pilot city");
  assert.equal(W.scopeLine([{ level: "region", label: "Region IV-A (CALABARZON)" }]), "Region: Region IV-A (CALABARZON)");
  assert.equal(W.scopeLine([{ level: "province", label: "Metro Manila" }, { level: "city", label: "City of Calamba, Laguna" }]), "Province: Metro Manila · City / town: City of Calamba, Laguna");
  assert.match(W.scopeLine([{ level: "none", label: "Typed town" }]), /No area yet/);
  assert.match(W.scopeLine([]), /No area yet/);
});

test("seats left count offers as taken; never below 0; no limit = no number", () => {
  assert.equal(W.seatsLeft(30, { confirmed: 20, offered: 3 }), 7);
  assert.equal(W.seatsLeft(30, { confirmed: 29, offered: 3 }), 0);
  assert.equal(W.seatsLeft(30, { confirmed: 10 }), 20, "before 0048 there is no offered number");
  assert.equal(W.seatsLeft(null, { confirmed: 10, offered: 0 }), null);
  assert.equal(W.seatsLeft(30, undefined), null);
});

test("calendar file: same UID, SEQUENCE = schedule version, Philippine times in UTC, escaped and folded", () => {
  const a = W.eventIcs(ev);
  assert.match(a, /UID:event-44444444-0000-0000-0000-000000000003@flameph\.org\r\n/);
  assert.match(a, /SEQUENCE:0\r\n/);
  assert.match(a, /DTSTART:20270109T010000Z\r\n/, "9:00 AM Manila = 01:00 UTC");
  assert.match(a, /DTEND:20270109T040000Z\r\n/);
  assert.match(a, /LOCATION:Imus City Hall\\, Session Hall\\; 2nd floor\\, City of Imus\\, Cavite/);
  assert.match(a, /Bring a notebook\.\\nA phone helps\./);
  assert.match(a, /STATUS:CONFIRMED/);
  assert.match(a, /TRIGGER:-PT24H/);
  for (const line of a.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, `folded: ${line}`);
  // Rescheduled: same UID, higher SEQUENCE, new time; cancelled: STATUS:CANCELLED.
  const b = W.eventIcs({ ...ev, starts_at: "2027-01-16T06:00:00.000Z", ends_at: null, schedule_version: 2 });
  assert.match(b, /UID:event-44444444-0000-0000-0000-000000000003@flameph\.org/);
  assert.match(b, /SEQUENCE:2\r\n/);
  assert.match(b, /DTSTART:20270116T060000Z\r\n/);
  assert.match(b, /DTEND:20270116T090000Z\r\n/, "no end time: 3 hours");
  assert.match(W.eventIcs({ ...ev, status: "cancelled", schedule_version: 3 }), /METHOD:CANCEL[\s\S]*STATUS:CANCELLED/);
});

test("Google Calendar link carries the current date, venue and page", () => {
  const u = new URL(W.googleCalendarUrl(ev));
  assert.equal(u.hostname, "calendar.google.com");
  assert.equal(u.searchParams.get("dates"), "20270109T010000Z/20270109T040000Z");
  assert.match(u.searchParams.get("location"), /Imus City Hall/);
  assert.match(u.searchParams.get("details"), /flameph\.org\/workshops\/workshop-imus-2027-01-09-ab12/);
});

test("change notice says exactly what changed", () => {
  const before = { starts_at: ev.starts_at, ends_at: ev.ends_at, venue: "Old Hall", city: "City of Imus", province: "Cavite", session: "am", status: "scheduled" };
  const lines = W.changeSummary(before, { ...before, starts_at: "2027-01-16T06:00:00.000Z", ends_at: null, venue: "New Hall", session: "pm" });
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^New date and time: Saturday, January 16, 2027|^New date and time: Saturday, 16 January 2027/);
  assert.match(lines[1], /Afternoon \(PM\)/);
  assert.match(lines[2], /New venue: New Hall, City of Imus, Cavite/);
  assert.deepEqual(W.changeSummary(before, { ...before, status: "cancelled" }), ["This session has been cancelled."]);
});

test("pilot settings: 24-hour offers and QR check-in off by default; new errors in plain words", () => {
  const p = W.pilotSettings({ enabled: true });
  assert.equal(p.offer_hours, 24);
  assert.equal(p.qr_attendance, false);
  for (const k of ["already_seated", "offer_expired", "no_offer", "below_taken"]) assert.ok(W.WORKSHOP_ERRORS[k], k);
  assert.match(W.workshopError("offer_expired"), /next person/);
});

test("nothing creates or publishes a session by itself: events are only inserted by a coordinator's open-session call", async () => {
  const sql = await read("supabase/migrations/0048_workshop_seat_offers.sql");
  const inserts = [...sql.matchAll(/insert into public\.events\b/g)].length;
  assert.equal(inserts, 1, "only workshop_open_session inserts an event");
  const open = sql.slice(sql.indexOf("create or replace function public.workshop_open_session"), sql.indexOf("-- 5. Seats and offers"));
  assert.match(open, /if me is null or not public\.workshop_covers\(p_city\) then raise exception 'not_allowed'/);
  assert.match(sql, /'qr_attendance', false/);
});

test("offers, reminders and change notices are delivered only from the live site, and hourly by a protected job", async () => {
  const server = await read("src/lib/workshops-server.ts");
  for (const fn of ["deliverSeatNews", "deliverScheduleChanges", "sendReminders"]) {
    const body = server.slice(server.indexOf(`export async function ${fn}`), server.indexOf("\n}\n", server.indexOf(`export async function ${fn}`)));
    assert.match(body, /if \(!admin \|\| !canMessageMembers\(\)\) return 0;/, `${fn} checks the live site before claiming anything`);
  }
  const vercel = JSON.parse(await read("vercel.json"));
  assert.ok(vercel.crons.some((c) => c.path === "/api/cron/workshops" && c.schedule === "10 * * * *"));
  const cron = await read("src/app/api/cron/workshops/route.ts");
  assert.match(cron, /authorization"\) !== `Bearer \$\{secret\}`/);
});

test("members answer an offer on the event card; the page links the calendar file and shows when it changed", async () => {
  const seat = await read("src/components/EventSeat.tsx");
  assert.match(seat, /mine === "offered"/);
  assert.match(seat, /name="answer" value="yes"/);
  assert.match(seat, /name="answer" value="no"/);
  const page = await read("src/app/workshops/[slug]/page.tsx");
  assert.match(page, /\$\{path\}\/calendar/);
  assert.match(page, /googleCalendarUrl/);
  assert.match(page, /rescheduled_at/);
  const route = await read("src/app/workshops/[slug]/calendar/route.ts");
  assert.match(route, /text\/calendar/);
  assert.match(route, /status === "draft"/);
});

test("coordinator pages: scope line, separate totals, session people with names only, change and cancel", async () => {
  const demand = await read("src/app/admin/workshops/page.tsx");
  for (const s of ["workshop_my_scope", "Still need a seat", "Confirmed seats", "Seat offers open", "Waitlist", "AM / PM / Either", "QR check-in"]) assert.ok(demand.includes(s), s);
  const session = await read("src/app/admin/workshops/sessions/[id]/page.tsx");
  assert.match(session, /workshop_session_people/);
  assert.doesNotMatch(session, /\b(email|mobile)\b/, "no contact details on the page");
  assert.match(session, /name="cancel" value="yes"/);
  const actions = await read("src/app/admin/workshops/actions.ts");
  assert.match(actions, /ctx\.supabase\.rpc\("workshop_update_session"/, "runs with the coordinator's own sign-in so the database checks the area");
  const admin = await read("src/app/admin/actions.ts");
  assert.match(admin, /tableName === "events" && id !== "new"\) after\(\(\) => runSeatJobs\(\)\)/, "the Events editor path also tells people");
});
