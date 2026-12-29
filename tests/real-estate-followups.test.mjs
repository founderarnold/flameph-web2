import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as F from "../src/lib/followups.ts";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const today = "2026-12-29", id = "a0000000-0000-4000-8000-000000000001";
const item = (o) => ({ key: `r:${id}`, kind: "r", name: "Ana", what: "", at: "2026-10-01T00:00:00Z", next_on: null, done: false, note: "", ...o });

test("today's list: late people first, then today, then new people without a date", () => {
  const g = F.groupFollowups([
    item({ name: "new", at: "2026-12-27T00:00:00Z" }), item({ name: "today", next_on: today }), item({ name: "late", next_on: "2026-12-20" }),
    item({ name: "next", next_on: "2026-12-30" }), item({ name: "old" }), item({ name: "finished", done: true }),
  ], today);
  assert.deepEqual(g.today.map((i) => i.name), ["late", "today", "new"]);
  assert.deepEqual([g.next, g.undated, g.done].map((x) => x.map((i) => i.name)), [["next"], ["old"], ["finished"]]);
});

test("the label says how late or how soon", () => {
  const say = (d) => F.dueText(item({ next_on: d }), today);
  assert.deepEqual(["2026-12-27", "2026-12-28", today, "2026-12-30", "2027-01-05"].map(say), ["Late by 2 days", "Late by 1 day", "Today", "Tomorrow", "In 7 days"]);
  assert.equal(F.dueText(item({}), today), "No date yet");
});

test("dates: buttons, the date box, never past and never beyond 180 days", () => {
  assert.equal(F.pickDate("3", "", today), "2027-01-01");
  assert.equal(F.pickDate("date", today, today), today);
  for (const d of ["2026-12-28", "2027-12-29", "2027-02-30", "", null, "soon"]) assert.equal(F.pickDate("date", d, today), null, String(d));
  assert.equal(F.pickDate("99", "", today), null);
});

test("keys and mobile numbers are checked", () => {
  assert.deepEqual(F.readKey(`b:${id}`), { kind: "b", id });
  for (const k of [`x:${id}`, id, "o:1", null, `b:${id},partner_id.eq.1`]) assert.equal(F.readKey(k), null);
  for (const m of ["0917 123 4567", "+63 917-123-4567", "639171234567"]) assert.equal(F.phMobile(m), "09171234567");
  for (const m of ["1234", "02 8123 4567", "", null]) assert.equal(F.phMobile(m), null);
});

test("only the partner's own people, private details locked, and the reminder has no names", async () => {
  const [server, actions, sql, cron, vercel, rights] = await Promise.all(["src/lib/followups-server.ts", "src/app/account/follow-ups/actions.ts", "supabase/migrations/0086_partner_followups.sql", "src/app/api/cron/follow-ups/route.ts", "vercel.json", "src/lib/data-rights-server.ts"].map(read));
  assert.match(server, /^import "server-only";/);
  assert.match(server, /from\("property_buyers"\)\.select\("id"\)\.eq\("id", key\.id\)\.eq\("partner_id", partner\)/);
  assert.match(server, /from\("property_referrals"\)\.select\("id"\)\.eq\("id", key\.id\)\.eq\("referrer_id", partner\)/);
  assert.match(actions, /isPropertyPartner\(db, user\.id\)/);
  assert.equal(actions.match(/await partnerDb\(\)/g).length, 3, "every action checks the partner");
  assert.deepEqual(Object.keys(F.reminderText(2)), ["title", "body"]);
  assert.equal(F.reminderText(1).title, "1 person to follow up today");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.partner_followups from anon, authenticated/);
  assert.doesNotMatch(sql, /create policy|drop |alter table public\.(?!partner_followups)/i);
  assert.match(cron, /Bearer \$\{secret\}/);
  assert.ok(JSON.parse(vercel).crons.some((c) => c.path === "/api/cron/follow-ups" && c.schedule === "0 23 * * *"), "7 AM Manila");
  assert.match(rights, /table: "partner_followups"/);
});

test("saves on the follow-up page open a new page, because redirecting back to itself can hang", async () => {
  const [page, actions, form] = await Promise.all(["src/app/account/follow-ups/page.tsx", "src/app/account/follow-ups/actions.ts", "src/components/GoForm.tsx"].map(read));
  for (const a of ["setFollowup", "writeDown", "deletePerson"]) {
    assert.doesNotMatch(page, new RegExp(`<form action=\\{${a}\\}`));
    assert.match(page, new RegExp(`<GoForm action=\\{${a}\\}`));
    assert.match(actions, new RegExp(`${a}\\(fd: FormData\\): Promise<string>`));
  }
  assert.match(form, /window\.location\.assign\(await action\(fd\)\)/);
});
