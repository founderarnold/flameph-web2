// FLAME PH Chat Phase 7, Step 4 (0075): who may call whom. The rules live in the database and are tested on a local copy
// (supabase/tests/0075-database-tests.sql, never on the live database); these check the wiring and the words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CALL_ANSWERS, CALL_DENIED_TEXT, callDeniedText } from "../src/lib/calls.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sql = read("supabase/migrations/0075_call_permissions.sql");
const undo = read("supabase/rollback/0075_call_permissions_undo.sql");

test("every answer the database can give has words, and the words match the database", () => {
  const fn = sql.slice(sql.indexOf("create or replace function public.call_permission"), sql.indexOf("create or replace function public.can_call"));
  const returned = [...fn.matchAll(/return '([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(returned)].sort(), [...CALL_ANSWERS].sort());
  for (const a of CALL_ANSWERS) if (a !== "ok") assert.ok(CALL_DENIED_TEXT[a]?.length > 5, a);
});

test("anything unexpected is treated as not allowed", () => {
  assert.equal(callDeniedText("ok"), null);
  assert.equal(callDeniedText("blocked"), "You can't call this person.");
  assert.equal(callDeniedText("something_new"), CALL_DENIED_TEXT.calls_off);
  assert.equal(callDeniedText(undefined), CALL_DENIED_TEXT.calls_off);
});

test("another member's moderation is never revealed", () => {
  assert.match(sql, /return 'unavailable'/);
  for (const t of Object.values(CALL_DENIED_TEXT)) assert.doesNotMatch(t, /suspend|banned|muted|closed/i);
});

test("the rules reuse the chat rules, and only signed-in members may ask", () => {
  for (const reused of ["public.member_is_active(", "public.is_blocked_between(", "public.conversation_settings", "public.chat_pilot_members", "public.chat_switch_mode(", "public.member_restrictions"]) {
    assert.ok(sql.includes(reused), reused);
  }
  assert.match(sql, /revoke all on function public\.call_permission\(uuid, text\) from public, anon;\s+grant execute on function public\.call_permission\(uuid, text\) to authenticated;/);
  assert.doesNotMatch(sql, /\bdrop\s+(table|column|schema)\b|\bdelete\s+from\b|\btruncate\b/i);
  // The call history check now also uses the rules, and a call is always in the caller's own name.
  assert.match(sql, /if new\.caller_id <> auth\.uid\(\) then raise exception 'call_not_yours'/);
});

test("the undo file puts the 0074 check back", () => {
  assert.match(undo, /not public\.chat_switch_on\(case new\.kind when 'video' then 'video_calls' else 'voice_calls' end\)/);
  assert.match(undo, /drop function if exists public\.call_permission\(uuid, text\);/);
});
