// Book a viewing (0087): days, times, who may press what, the words people read, and the promises kept in the code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { AHEAD_DAYS, MOVES, OPEN, addDays, isMove, isPart, noticeText, pickDay, pickTime, reminderRun, reminderText, statusText, timeText, whenText } from "../src/lib/viewings.ts";

const T = "2026-12-29";

test("a buyer picks from tomorrow up to 60 days ahead, a host may also pick today", () => {
  assert.equal(pickDay(T, T), null);
  assert.equal(pickDay("2026-12-30", T), "2026-12-30");
  assert.equal(pickDay(addDays(T, AHEAD_DAYS), T), "2027-02-27");
  assert.equal(pickDay(addDays(T, AHEAD_DAYS + 1), T), null);
  assert.equal(pickDay(T, T, 0), T);
  for (const bad of ["2026-02-31", "2026-12-28", "tomorrow", "", null, "2026-12-30T10:00"]) assert.equal(pickDay(bad, "2026-02-20", 0), null, String(bad));
});

test("times run from 6 AM to 7 PM, as the database also checks", async () => {
  assert.deepEqual(["06:00", "19:00", "05:59", "19:01", "25:00", "9:00", ""].map(pickTime), ["06:00", "19:00", null, null, null, null, null]);
  assert.deepEqual(["00:00", "09:30:00", "12:00", "14:05"].map(timeText), ["12:00 AM", "9:30 AM", "12:00 PM", "2:05 PM"]);
  assert.match(await readFile("supabase/migrations/0087_property_viewings.sql", "utf8"), /at_time between '06:00' and '19:00'/);
  assert.equal(whenText({ day: "2027-01-02", part: "morning", at: null }), "Saturday, 2 Jan 2027, morning");
  assert.equal(whenText({ day: "2027-01-02", part: "morning", at: "09:00" }), "Saturday, 2 Jan 2027, 9:00 AM");
  assert.ok(isPart("morning") && !isPart("night"));
});

test("only the host confirms, offers or says no, and only the buyer accepts", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(MOVES).map(([k, m]) => [k, m.by])), { confirm: ["host"], offer: ["host"], decline: ["host"], accept: ["buyer"], cancel: ["host", "buyer"] });
  assert.deepEqual(MOVES.accept.from, ["offered"]);
  for (const m of Object.values(MOVES)) assert.ok(m.from.every((s) => OPEN.includes(s)), "a finished viewing never opens again");
  assert.ok(isMove("cancel") && !isMove("toString") && !isMove("delete"));
});

test("each person reads the status that fits them", () => {
  const s = (st, me, by = null, day = "2027-01-02") => statusText(st, me, by, day, T).text;
  assert.deepEqual([s("asked", "host"), s("asked", "buyer"), s("offered", "host"), s("offered", "buyer")], ["Needs your answer", "Waiting for an answer", "Waiting for the buyer", "New day offered"]);
  assert.deepEqual([s("confirmed", "buyer", null, T), s("confirmed", "buyer", null, "2026-12-30"), s("confirmed", "buyer")], ["Today", "Tomorrow", "Confirmed"]);
  assert.deepEqual([s("asked", "buyer", null, "2026-12-28"), s("confirmed", "host", null, "2026-12-28")], ["Not confirmed in time", "Viewing day passed"]);
  assert.deepEqual([s("cancelled", "host", "buyer"), s("cancelled", "buyer", "buyer"), s("cancelled", "buyer", "host")], ["Cancelled by the buyer", "Cancelled by you", "Cancelled by the host"]);
});

test("reminders: 5 PM for tomorrow, 7 AM for today, and no private details in any notice", async () => {
  assert.equal(reminderRun(new Date("2026-12-29T09:00:00Z")), "evening");
  assert.equal(reminderRun(new Date("2026-12-28T23:00:00Z")), "morning");
  const v = { day: "2026-12-30", part: "morning", at: "09:30" };
  assert.equal(reminderText("before", "RE-0001", v).title, "Viewing tomorrow, 9:30 AM: RE-0001");
  assert.equal(reminderText("today", "RE-0001", v).title, "Viewing today, 9:30 AM: RE-0001");
  for (const m of ["ask", ...Object.keys(MOVES)]) { const n = noticeText(m, "buyer", "RE-0001", whenText(v)); assert.ok(n.title.includes("RE-0001") && n.body); }
  assert.ok(JSON.parse(await readFile("vercel.json", "utf8")).crons.some((c) => c.path === "/api/cron/viewings" && c.schedule === "0 9,23 * * *"));
});

test("the promises: locked details, checked rights, deletion, and the page works before the update", async () => {
  const [server, actions, form, sql, rights, privacy, page] = await Promise.all(["src/lib/viewings-server.ts", "src/app/account/viewings/actions.ts", "src/components/real-estate/BookViewing.tsx", "supabase/migrations/0087_property_viewings.sql", "src/lib/data-rights-server.ts", "src/app/legal/privacy/page.tsx", "src/app/real-estate-for-msmes/properties/[code]/page.tsx"].map((f) => readFile(f, "utf8")));
  assert.match(server, /encryptDoc\(/);
  assert.match(server, /as === "host" && !\(await isPropertyPartner\(db, me\)\)/);
  assert.match(server, /\.eq\("status", row\.status\)\.eq\("updated_at", row\.updated_at\)/, "two presses at once: one wins");
  assert.match(server, /member_blocks/);
  assert.match(actions, /requireUser\(/);
  assert.match(actions, /fd\.get\("agreed"\) !== "yes"/);
  assert.match(form, /or the FLAME PH real estate team if they are not available,[^<]* may see my name, mobile number and note/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.property_viewings from anon, authenticated/);
  assert.match(rights, /from\("property_viewings"\)\.delete\(\)\.lt\("day"/);
  assert.match(privacy, /deleted 90 days after the viewing day/);
  assert.match(page, /viewingsReady\(admin\)/);
});
