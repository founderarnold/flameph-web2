import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const stats = await readFile(new URL("../src/lib/stats.ts", import.meta.url), "utf8");

test("a failed stats fetch is thrown inside the cache, so it is never cached", () => {
  const callRpc = stats.slice(stats.indexOf("async function callRpc"), stats.indexOf("async function loadOrNull"));
  assert.match(callRpc, /if \(error\) throw new Error/);
  assert.doesNotMatch(callRpc, /return null/);
});

test("each cached loader goes through callRpc, and callers get null only after a retry", () => {
  for (const fn of ["public_stats", "weekly_member_growth", "member_provinces"]) {
    assert.match(stats, new RegExp(`unstable_cache\\(\\s*\\(\\) => callRpc<[^>]+>\\("${fn}"`));
    assert.match(stats, new RegExp(`loadOrNull\\(cached\\w+, "${fn}"\\)`));
  }
  assert.match(stats, /attempt <= 2/);
  assert.match(stats, /return null;\s*}\s*$/m);
});
