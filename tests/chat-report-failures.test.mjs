// Owner 24 Dec 2026: write down every partner-site chat report that fails, and why.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../src/app/api/ecosystem/chat-threads/route.ts", import.meta.url), "utf8");

test("every refused chat report is written to the access log with its reason", () => {
  for (const why of ["off", "unknown_member", "not_active", "read_failed", "save_failed"]) {
    assert.match(route, new RegExp(`"refused", \`${why} \\$\\{ref\\}\``), why);
  }
  // Each result other than saved/unchanged/invalid now has a log line right after it.
  for (const r of ["off", "unknown_member", "skipped", "failed"]) {
    const pushes = route.split(`result: "${r}" });`).slice(1);
    assert.ok(pushes.length > 0, r);
    for (const after of pushes) assert.match(after.slice(0, 40), /^\s*await log\(/, r);
  }
});

test("a bad signature goes to the server log only, never with the token", () => {
  assert.match(route, /console\.error\("chat-thread call refused: bad or reused signature"\)/);
  assert.doesNotMatch(route, /console\.error\([^)]*token/);
});
