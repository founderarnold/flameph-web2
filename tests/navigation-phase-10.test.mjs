// Navigation Phase 10 (6 Dec 2026): QA and regression pass after Phases 1-9.
// Browser check: scripts/release/nav-route-matrix.mjs (every menu link x visitor, member and every sample role).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");

test("a calculator link keeps its calculator through the sign-in step (only known calculators, same-site path)", async () => {
  const src = await read("src/app/(member)/workspace/calculators/page.tsx");
  assert.match(src, /CALCULATORS\.some\(\(c\) => c\.id === calc\)/);
  assert.match(src, /if \(known\) await requireUser\(`\/workspace\/calculators\?calc=\$\{encodeURIComponent\(calc\)\}`\);/);
  assert.match(src, /else await requireUser\("\/workspace\/calculators"\);/);
});

test("the route matrix covers every person the sample stand-in knows and every menu list", async () => {
  const src = await read("scripts/release/nav-route-matrix.mjs");
  for (const list of ["SECTIONS", "GOAL_EXTRAS", "QUICK_SHORTCUTS", "MEMBER_SHORTCUTS", "WORKSPACE_LINKS", "ROLE_LINKS", "CREATE_ACTIONS", "PLATFORM_LINKS", "DESK_EXTRAS"])
    assert.match(src, new RegExp(`M\\.${list}`), list);
  assert.match(src, /nav\.json/);
  assert.match(src, /more\.json/);
  assert.match(src, /member-shell\.ts/);
  assert.match(src, /\.\.\.Object\.keys\(PERSONAS\), \.\.\.Object\.keys\(SIGNUP_PERSONAS\)/);
  assert.doesNotMatch(src, /method: "POST"/, "read-only: page loads only");
});
