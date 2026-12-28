// FLAME PH Chat Phase 7, Step 15 (0080): video and group calls for paid members. The database rules are tested on a
// local copy (supabase/tests/0080-database-tests.sql, never on the live database); these check the helpers and wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_CHAT_MODES, anyPaid, chatModes, isLockedSwitch, modesFor, modesFromForm, paidRulesReady, switchesFor,
} from "../src/lib/chat-switches.ts";
import { PAID_CALL_RULES, PAID_TIERS, TIERS, allowanceText, isPaidTier, paidUntilFromForm } from "../src/lib/paid-calls.ts";
import { CALL_DENIED_TEXT, CALL_PRIVACY_LABEL, callDeniedText } from "../src/lib/calls.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sql = read("supabase/migrations/0080_paid_call_rules.sql");
const undo = read("supabase/rollback/0080_paid_call_rules_undo.sql");

test("the approved numbers are the same in the app and the database", () => {
  assert.deepEqual([...PAID_TIERS], ["starter", "micro", "neo", "pro", "champion"]);
  assert.deepEqual(TIERS.filter(isPaidTier), [...PAID_TIERS]);
  assert.equal(isPaidTier("free"), false);
  assert.match(sql, /'max_people', 5,/);
  assert.match(sql, /'call_minutes', jsonb_build_object\('starter', 30, 'micro', 30, 'neo', 30, 'pro', 60, 'champion', 60\)/);
  assert.match(sql, /'monthly_minutes', jsonb_build_object\('starter', 120, 'micro', 240, 'neo', 360, 'pro', 480, 'champion', 600\)/);
  assert.match(sql, /'daily_starts', 5,/);
  assert.deepEqual(PAID_CALL_RULES.callMinutes, { starter: 30, micro: 30, neo: 30, pro: 60, champion: 60 });
  assert.deepEqual(PAID_CALL_RULES.monthlyMinutes, { starter: 120, micro: 240, neo: 360, pro: 480, champion: 600 });
  assert.equal(PAID_CALL_RULES.maxPeople, 5);
  assert.equal(PAID_CALL_RULES.cameraStartsOff, true);
});

test("before 0080 is live, video and group calls stay locked off", () => {
  assert.equal(paidRulesReady({}), false);
  assert.equal(isLockedSwitch("video_calls"), true);
  const m = chatModes({ video_calls: "paid", group_calls: "pilot" });
  assert.equal(m.video_calls, "off");
  assert.equal(m.group_calls, "off");
  const v = modesFromForm((n) => ({ sw_video_calls: "paid" })[n] ?? null, DEFAULT_CHAT_MODES);
  assert.equal(v.video_calls, "off");
});

test("after 0080: Off, Pilot or Paid members, never Everyone", () => {
  const ready = paidRulesReady({ paid_call_rules: { version: 1 } });
  assert.equal(ready, true);
  assert.equal(isLockedSwitch("video_calls", ready), false);
  assert.equal(isLockedSwitch("group_calls", ready), false);
  assert.deepEqual([...modesFor("video_calls")], ["off", "pilot", "paid"]);
  assert.deepEqual([...modesFor("voice_calls")], ["off", "pilot", "everyone"]);
  const m = chatModes({ video_calls: "everyone", group_calls: "paid", voice_calls: "paid" }, ready);
  assert.equal(m.video_calls, "paid", "a stored everyone reads as paid, like the database");
  assert.equal(m.group_calls, "paid");
  assert.equal(m.voice_calls, "off", "voice calls have no paid mode");
  const v = modesFromForm((n) => ({ sw_video_calls: "everyone", sw_group_calls: "pilot" })[n] ?? null, DEFAULT_CHAT_MODES, ready);
  assert.equal(v.video_calls, "off", "everyone is never saved for video");
  assert.equal(v.group_calls, "pilot");
  assert.equal(v.voice_calls, "off");
});

test("on by itself for paid members only", () => {
  const m = { ...DEFAULT_CHAT_MODES, video_calls: "paid", group_calls: "pilot" };
  assert.equal(anyPaid(m), true);
  assert.equal(anyPaid(DEFAULT_CHAT_MODES), false);
  assert.equal(switchesFor(m, false, true).video_calls, true, "paid member: on");
  assert.equal(switchesFor(m, true, false).video_calls, false, "Free member: off, even in the pilot");
  assert.equal(switchesFor(m, false, true).group_calls, false, "pilot mode: paid but not in the pilot");
  assert.equal(switchesFor(m, true, true).group_calls, true, "pilot mode: pilot and paid");
  assert.equal(switchesFor(m, true, true).voice_calls, false, "voice unchanged (off)");
});

test("the database update is additive and leaves the switches Off", () => {
  assert.doesNotMatch(sql, /\bdrop\s+(table|column|schema)\b|\bdelete\s+from\b|\btruncate\b/i);
  assert.doesNotMatch(sql, /update public\.settings/i, "does not change any saved switch");
  assert.match(sql, /when v = 'everyone' then 'paid'/);
  assert.match(sql, /if p_kind = 'video' and public\.member_paid_tier\(p_starter\) is null then return 'not_paid'/);
  assert.match(sql, /call_permission_as\(k\.conversation_id, k\.kind, k\.caller_id, false\)/, "answering checks the starter");
  assert.match(sql, /revoke all on function public\.call_permission_as\(uuid, text, uuid, boolean\) from public, anon, authenticated;/);
  assert.match(sql, /revoke all on function public\.my_call_allowance\(\) from public, anon;\s+grant execute on function public\.my_call_allowance\(\) to authenticated;/);
  assert.match(sql, /if not public\.is_trusted\(\) then new\.paid_until = old\.paid_until;/);
  assert.match(undo, /backup_0080_undo/);
  assert.match(undo, /'video_calls', 'off', 'group_calls', 'off'/);
});

test("new refusals have kind words, and calls say encrypted in transit, never end-to-end", () => {
  for (const a of ["not_paid", "minutes_used_up", "daily_limit"]) assert.ok(callDeniedText(a).length > 20, a);
  assert.match(CALL_DENIED_TEXT.not_paid, /Voice calls stay free/);
  assert.equal(CALL_PRIVACY_LABEL, "Encrypted in transit");
  for (const f of ["src/lib/calls.ts", "src/lib/chat-switches.ts", "src/lib/paid-calls.ts", "src/app/admin/chat-launch/page.tsx"]) {
    assert.doesNotMatch(read(f).replace(/NOT end-to-end encrypted and must never say so/g, ""), /end-to-end encrypted/i, f);
  }
});

test("member allowance line and the admin end date", () => {
  assert.equal(allowanceText({ paid: true, tier: "starter", left_minutes: 82, monthly_minutes: 120, call_minutes: 30 }),
    "Starter: 82 of 120 video and group minutes left this month. Calls up to 30 minutes.");
  assert.match(allowanceText(null), /paid FLAME PH members/);
  assert.equal(paidUntilFromForm(""), null);
  assert.equal(paidUntilFromForm("2027-01-31"), "2027-01-31T15:59:59.000Z");
  assert.equal(paidUntilFromForm("2027-02-30"), undefined);
  assert.equal(paidUntilFromForm("31/01/2027"), undefined);
});

test("Admin > Members can set a tier with an end date and a reason, kept in the audit log", () => {
  const actions = read("src/app/admin/actions.ts");
  const fn = actions.slice(actions.indexOf("export async function setMemberTier"), actions.indexOf("export async function deleteMember"));
  assert.match(fn, /adminContext\(\["super_admin", "admin"\]\)/);
  assert.match(fn, /if \(why\.length < 3\) return back\("why"\)/);
  assert.match(fn, /ctx\.audit\("member_tier", "profiles", id, \{ before, after, why \}\)/);
  assert.match(read("src/app/admin/members/page.tsx"), /<TierControl id=\{p\.id\}/);
});
