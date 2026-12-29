// Results page for admins (29 Dec 2026): how many inquiries, applicants, referrals and viewings, and which partners are active.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as R from "../src/lib/real-estate-results.ts";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const today = "2026-12-29";
const at = (...days) => days.map((d) => ({ at: `${d}T04:00:00Z` }));

test("a day is a Manila day, also for records saved before 8 AM Manila", () => {
  assert.equal(R.manilaDay("2026-12-28T16:00:00Z"), "2026-12-29");
  assert.equal(R.manilaDay("2026-12-28T15:59:59Z"), "2026-12-28");
});

test("30 days means today and the 29 days before, compared with the 30 days before that", () => {
  const rows = at("2026-12-29", "2026-11-30", "2026-11-29", "2026-10-31", "2026-10-30");
  assert.deepEqual(R.tally(rows, "30", today), { now: 2, before: 2 });
  assert.deepEqual(R.tally(rows, "all", today), { now: 5, before: null });
  assert.deepEqual(R.tally(rows, "7", today), { now: 1, before: 0 });
});

test("viewings are deleted 90 days after their day, so a longer look back is not compared", () => {
  assert.equal(R.tally(at("2026-12-29"), "90", today, 90).before, null);
  assert.equal(R.tally(at("2026-12-29"), "30", today, 90).before, 0);
  assert.equal(R.tally(at("2026-12-29"), "90", today).before, 0);
});

test("the comparison is in plain words", () => {
  assert.equal(R.changeText({ now: 7, before: 4 }, "30"), "3 more than the 30 days before");
  assert.equal(R.changeText({ now: 4, before: 7 }, "7"), "3 fewer than the 7 days before");
  assert.equal(R.changeText({ now: 4, before: 4 }, "90"), "Same as the 90 days before");
  assert.equal(R.changeText({ now: 4, before: null }, "all"), null);
});

test("an unknown period in the address falls back to 30 days", () => {
  for (const v of [undefined, "", "31", "toString", ["7"]]) assert.equal(R.periodOf(v), "30");
  assert.equal(R.periodOf("all"), "all");
});

test("six months, newest first, over the new year, and a dash where records are already deleted", () => {
  const m = R.byMonth({ a: at("2027-01-02", "2026-12-31", "2026-12-01"), b: at("2027-01-02") }, "2027-01-05", { b: 90 });
  assert.deepEqual(m.map((x) => x.label), ["Jan 2027", "Dec 2026", "Nov 2026", "Oct 2026", "Sep 2026", "Aug 2026"]);
  assert.deepEqual(m.slice(0, 3).map((x) => x.counts.a), [1, 2, 0]);
  assert.deepEqual(m.map((x) => x.counts.b), [1, 0, 0, null, null, null]);
});

test("a partner is active after an introduction or a viewing in the period; the others are quiet", () => {
  const referrals = [{ by: "ana", at: "2026-12-20T00:00:00Z" }, { by: "ana", at: "2026-12-22T00:00:00Z" }, { by: "ben", at: "2026-01-01T00:00:00Z" }];
  const viewings = [{ by: "cat", at: "2026-12-28T00:00:00Z" }, { by: "ana", at: "2026-12-21T00:00:00Z" }];
  const r = R.partnerActivity(["ana", "ben", "dan"], referrals, viewings, "30", today);
  assert.deepEqual(r.active, [{ id: "ana", referrals: 2, viewings: 1, last: "2026-12-22" }, { id: "cat", referrals: 0, viewings: 1, last: "2026-12-28" }]);
  assert.deepEqual(r.quiet, ["ben", "dan"]);
  assert.deepEqual(R.partnerActivity(["ben"], referrals, [], "all", today).quiet, []);
});

test("the page is for admins, shows no client details, and never turns a failed read into a zero", async () => {
  const [page, server, menu, home] = await Promise.all(["src/app/admin/real-estate/results/page.tsx", "src/lib/real-estate-results-server.ts", "src/lib/admin/menu.ts", "src/app/admin/real-estate/page.tsx"].map(read));
  assert.match(page, /adminContext\(\["super_admin", "admin"\]\)/);
  assert.match(menu, /\/admin\/real-estate\/results/);
  assert.match(home, /\/admin\/real-estate\/results/);
  for (const m of server.matchAll(/\.select\("([^"]+)"/g)) assert.doesNotMatch(m[1], /\b(email|mobile|details|client_id|buyer_id|answer|ask|property_code|reference_number)\b|(^|, )name\b|\*/, m[1]);
  assert.doesNotMatch(server, /\.from\([^;]*\.(insert|update|upsert|delete)\(|\.rpc\(/);
  assert.match(server, /return failed \? null/);
  assert.match(page, /Could not be read/);
});
