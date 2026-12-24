// FLAME PH Chat Phase 7, Step 3 (0074): call switches and call history. The database rules are tested on a local copy
// (supabase/tests/0074-database-tests.sql, never on the live database); these check the helpers and the wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CALL_SWITCH_NAMES, CHAT_SWITCH_NAMES, DEFAULT_CHAT_MODES, SWITCH_NAMES, anyPilot, chatModes, isLockedSwitch, modesFromForm,
  switchesFor,
} from "../src/lib/chat-switches.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sql = read("supabase/migrations/0074_call_switches.sql");
const undo = read("supabase/rollback/0074_call_switches_undo.sql");
const page = read("src/app/admin/chat-launch/page.tsx");

test("seven call switches, after the chat phases, all off by default", () => {
  assert.deepEqual(CALL_SWITCH_NAMES, ["voice_calls", "call_relay", "call_browser_help", "quick_inbox", "full_chat_app", "video_calls", "group_calls"]);
  assert.deepEqual(SWITCH_NAMES, [...CHAT_SWITCH_NAMES, ...CALL_SWITCH_NAMES]);
  for (const k of CALL_SWITCH_NAMES) assert.equal(DEFAULT_CHAT_MODES[k], "off", k);
  // An old row from 0073 (no call keys) reads as calls off, phases as they were.
  const m = chatModes({ live: "everyone", groups: "pilot", metrics: "off" });
  for (const k of CALL_SWITCH_NAMES) assert.equal(m[k], "off", k);
  assert.equal(m.groups, "pilot");
  assert.equal(anyPilot(chatModes(null)), false);
});

test("video and group calls are locked off, whatever the row or the form says", () => {
  assert.equal(isLockedSwitch("video_calls"), true);
  assert.equal(isLockedSwitch("group_calls"), true);
  assert.equal(isLockedSwitch("voice_calls"), false);
  assert.equal(isLockedSwitch("groups"), false);
  const m = chatModes({ video_calls: "everyone", group_calls: "pilot", voice_calls: "pilot" });
  assert.equal(m.video_calls, "off");
  assert.equal(m.group_calls, "off");
  assert.equal(m.voice_calls, "pilot");
  const v = modesFromForm((n) => ({ sw_video_calls: "everyone", sw_group_calls: "pilot", sw_voice_calls: "pilot", sw_call_relay: "nope" })[n] ?? null, DEFAULT_CHAT_MODES);
  assert.equal(v.video_calls, "off");
  assert.equal(v.group_calls, "off");
  assert.equal(v.voice_calls, "pilot");
  assert.equal(v.call_relay, "off");
});

test("voice calls on Pilot only reach pilot members only", () => {
  const m = chatModes({ voice_calls: "pilot" });
  assert.equal(switchesFor(m, true).voice_calls, true);
  assert.equal(switchesFor(m, false).voice_calls, false);
  assert.equal(switchesFor(m, true).video_calls, false);
});

test("the database update only adds, keeps existing switch values, and locks video and group", () => {
  assert.doesNotMatch(sql, /\bdrop\s+(table|column|schema)\b|\balter\s+table\s+\S+\s+(drop|rename)\b|\bdelete\s+from\b|\btruncate\b/i);
  // Existing keys win over the new defaults (jsonb || with the old row on the right).
  assert.match(sql, /set value = jsonb_build_object\('voice_calls', 'off', 'call_relay', 'off', 'video_calls', 'off', 'group_calls', 'off'\) \|\| value/);
  assert.match(sql, /when p_name in \('video_calls', 'group_calls'\) then 'off'/);
  assert.match(sql, /when p_name in \('metrics', 'voice_calls', 'call_relay'\) then 'off'/);
  // Locked down: RLS on, no rights for visitors or the server key, members read only their own calls.
  assert.match(sql, /alter table public\.calls enable row level security/);
  assert.match(sql, /revoke all on public\.calls from public, anon, authenticated, service_role;\s+grant select on public\.calls to authenticated;/);
  assert.match(sql, /using \(auth\.uid\(\) in \(caller_id, callee_id\)\)/);
  assert.doesNotMatch(sql, /grant (insert|update|delete|all)[^;]*public\.calls/i);
  // No sound, address or phone number is ever stored.
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /\b(ip_address|audio|recording|transcript|phone_number|sdp|candidate)\b/i);
});

test("the undo file backs up first and puts 0073's switch rules back", () => {
  assert.ok(undo.indexOf("create table backup_0074_undo.calls") < undo.indexOf("drop table if exists public.calls"));
  assert.match(undo, /value - 'voice_calls' - 'call_relay' - 'video_calls' - 'group_calls'/);
  assert.match(undo, /when v in \('off', 'pilot', 'everyone'\) then v when p_name = 'metrics' then 'off' else 'everyone' end/);
});

test("Admin > Chat launch shows the call switches, with video and group locked", () => {
  assert.match(page, /CALL_SWITCH_NAMES\.map/);
  assert.match(page, /disabled=\{disabled \|\| \(locked && m !== "off"\)\}/);
  assert.match(page, /These need database update 0074/);
  assert.match(page, /turns every call switch off/);
});
