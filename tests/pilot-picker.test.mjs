// Admin > Chat launch: pick pilot members from a list, labelled Founder / Admin / Member (owner's ask, 24 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanSearch, pickerRows } from "../src/lib/pilot-picker.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("admins first, each person labelled, pilot and suspended shown", () => {
  const rows = pickerRows(
    [
      { id: "m1", full_name: "Zed", member_code: "FP-1", city: null, status: "active" },
      { id: "a1", full_name: "Carla", member_code: "FP-2", city: "Lipa", status: "active" },
      { id: "f1", full_name: "Arnold", member_code: "FP-3", city: null, status: "active" },
      { id: "s1", full_name: "Eli", member_code: null, city: null, status: "suspended" },
      { id: "c1", full_name: "", member_code: null, city: null, status: null },
    ],
    [{ user_id: "a1", role: "admin" }, { user_id: "f1", role: "super_admin" }, { user_id: "m1", role: "chapter_leader" }],
    new Map([["a1", "carla@x.test"]]),
    new Set(["f1"]),
    { chapter_leader: "Chapter head" },
  );
  assert.deepEqual(rows.map((r) => [r.name, r.level]), [["Arnold", "Founder"], ["Carla", "Admin"], ["Eli", "Member"], ["FLAME PH member", "Member"], ["Zed", "Member"]]);
  assert.equal(rows[0].inPilot, true);
  assert.equal(rows[1].email, "carla@x.test");
  assert.deepEqual(rows.find((r) => r.id === "m1").roles, ["Chapter head"]);
  assert.equal(rows.find((r) => r.id === "s1").canAdd, false);
  assert.equal(rows.find((r) => r.id === "c1").canAdd, true);
});

test("search words are made safe for the database filter", () => {
  assert.equal(cleanSearch("ana%,(x)*"), "anax");
  assert.equal(cleanSearch(undefined), "");
  assert.equal(cleanSearch("x".repeat(100)).length, 60);
});

test("one-tap add is checked on the server and the email box stays", () => {
  const actions = read("src/app/admin/chat-launch/actions.ts");
  const page = read("src/app/admin/chat-launch/page.tsx");
  assert.match(actions, /const pick = String\(fd\.get\("pick"\)/);
  assert.match(actions, /from\("profiles"\)\.select\("id"\)\.eq\("id", pick\)/);
  assert.match(actions, /adminContext\(\["super_admin", "admin"\]\)/);
  assert.match(page, /name="pick" value=\{m\.id\}/);
  assert.match(page, /id="who" name="who"/);
  // Enter in a box must not add the first person in the list.
  assert.match(page, /<button type="submit" disabled hidden/);
});
