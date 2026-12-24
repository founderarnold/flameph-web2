// FLAME PH Chat, Launch phase (0073): switches for each chat phase, the 2-week pilot and its measuring.
// The database rules are tested on a local copy (supabase/tests/0073-database-tests.sql, never on the live database);
// these check the helpers and the wiring.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CHAT_SWITCH_NAMES, DEFAULT_CHAT_MODES, MIN_SENDS_TO_JUDGE, anyPilot, chatModes, isComplaintReason, judgeSpeed, modesFromForm,
  msText, pct, switchesFor,
} from "../src/lib/chat-switches.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sql = read("supabase/migrations/0073_chat_launch.sql");
const undo = read("supabase/rollback/0073_chat_launch_undo.sql");

test("the starting point is today's chat: every phase for everyone, measuring off", () => {
  assert.deepEqual(chatModes(null), DEFAULT_CHAT_MODES);
  assert.deepEqual(CHAT_SWITCH_NAMES, ["live", "hub", "comforts", "groups", "team", "languages", "metrics"]);
  for (const k of CHAT_SWITCH_NAMES.filter((k) => k !== "metrics")) assert.equal(DEFAULT_CHAT_MODES[k], "everyone", k);
  assert.equal(DEFAULT_CHAT_MODES.metrics, "off");
  // The migration seeds the same row, and never overwrites one that exists.
  assert.match(sql, /'live', 'everyone', 'hub', 'everyone', 'comforts', 'everyone', 'groups', 'everyone',\s+'team', 'everyone', 'languages', 'everyone', 'metrics', 'off'\), true\)\s+on conflict \(key\) do nothing/);
});

test("odd stored values fall back safely, like the database does", () => {
  const m = chatModes({ groups: "pilot", team: "off", live: true, hub: "everybody", metrics: "pilot", extra: "off" });
  assert.equal(m.groups, "pilot");
  assert.equal(m.team, "off");
  assert.equal(m.live, "everyone"); // true is not a mode
  assert.equal(m.hub, "everyone");
  assert.equal(m.metrics, "pilot");
  assert.ok(!("extra" in m));
  assert.match(sql, /case when v in \('off', 'pilot', 'everyone'\) then v when p_name = 'metrics' then 'off' else 'everyone' end/);
});

test("pilot switches are on only for pilot members", () => {
  const m = chatModes({ groups: "pilot", team: "off", metrics: "pilot" });
  assert.equal(anyPilot(m), true);
  assert.equal(anyPilot(DEFAULT_CHAT_MODES), false);
  const inPilot = switchesFor(m, true);
  const outside = switchesFor(m, false);
  assert.equal(inPilot.groups, true);
  assert.equal(outside.groups, false);
  assert.equal(inPilot.team, false);
  assert.equal(inPilot.metrics, true);
  assert.equal(outside.metrics, false);
  assert.equal(outside.live, true);
});

test("the admin form saves only known switches and modes", () => {
  const form = { sw_groups: "off", sw_live: "pilot", sw_hub: "drop", sw_bogus: "off" };
  const v = modesFromForm((n) => form[n] ?? null, DEFAULT_CHAT_MODES);
  assert.equal(v.version, 1);
  assert.equal(v.groups, "off");
  assert.equal(v.live, "pilot");
  assert.equal(v.hub, "everyone");
  assert.ok(!("bogus" in v));
});

test("speed is judged against 95% under 2 seconds, only with enough sends", () => {
  assert.deepEqual(judgeSpeed({ arrivals: 0, under_2s: 0 }), { share: null, verdict: "wait" });
  assert.equal(judgeSpeed({ arrivals: 50, under_2s: 50 }).verdict, "wait");
  assert.equal(judgeSpeed({ arrivals: MIN_SENDS_TO_JUDGE, under_2s: 190 }).verdict, "pass");
  assert.equal(judgeSpeed({ arrivals: MIN_SENDS_TO_JUDGE, under_2s: 189 }).verdict, "fail");
  assert.equal(msText(850), "850 ms");
  assert.equal(msText(1240), "1.2 s");
  assert.equal(msText(600000), "over 60 s");
  assert.equal(pct(0.9567), "95.6%");
  assert.equal(isComplaintReason("slow"), true);
  assert.equal(isComplaintReason("drop table"), false);
});

test("the phone times each send until it comes back live, and saves numbers only", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const listeners = {};
  globalThis.window = globalThis;
  globalThis.document = { visibilityState: "visible", addEventListener: (n, f) => { listeners[n] = f; }, removeEventListener: () => {} };
  const sent = [];
  const supabase = { rpc: (name, args) => { sent.push({ name, args }); return Promise.resolve({ error: null }); } };
  const { makeChatMeter } = await import("../src/lib/chat-metrics.ts");
  let live = true;
  let clock = 0;
  const realPerf = globalThis.performance;
  Object.defineProperty(globalThis, "performance", { value: { now: () => clock }, configurable: true });
  try {
    const m = makeChatMeter(supabase, "chat", () => live);
    m.start("a"); clock = 640; m.echo("a");
    m.start("b"); clock = 700; m.fail("b", "message_rate_limit"); m.start("b"); clock = 2900; m.echo("b"); // retry counts from the first tap
    m.start("c"); mock.timers.tick(60000); // never came back live
    live = false; m.start("d"); mock.timers.tick(60000);
    m.stop();
    // Sent in small batches (every 15 seconds and when the screen closes), always to the same database function.
    assert.ok(sent.every((x) => x.name === "log_chat_events"));
    assert.deepEqual(sent.flatMap((x) => x.args.p_events), [
      { kind: "arrival", ms: 640, place: "chat" },
      { kind: "send_failed", code: "message_rate_limit", place: "chat" },
      { kind: "arrival", ms: 2260, place: "chat" },
      { kind: "arrival", code: "no_echo", place: "chat" },
      { kind: "arrival", code: "not_live", place: "chat" },
    ]);
    assert.doesNotMatch(JSON.stringify(sent), /body|text|conversation/);
  } finally {
    mock.timers.reset();
    Object.defineProperty(globalThis, "performance", { value: realPerf, configurable: true });
    delete globalThis.document;
  }
});

test("chat pages read the switches, and the old ways keep working", () => {
  const list = read("src/app/(member)/messages/page.tsx");
  assert.match(list, /const sw = await myChatSwitches\(supabase, user\.id\)/);
  assert.match(list, /const hasGroups = !groupsRes\.error && sw\.on\.groups;/);
  assert.match(list, /teamRes\.error \|\| !sw\.on\.team/);
  assert.match(list, /shownInMessages\(c, user\.id, sw\.on\.team\)/); // owner answers in Messages (rule in unread-count.ts, 23 Dec 2026)
  assert.match(read("src/lib/unread-count.ts"), /!teamOn && \(c\.member_a === me \|\| c\.member_b === me\)/);
  assert.match(list, /kind: "unread_check", n1: badge, n2: shownUnread/);
  const chat = read("src/app/(member)/messages/[id]/page.tsx");
  assert.match(chat, /live=\{sw\.on\.live\} measure=\{sw\.on\.metrics\}/);
  assert.match(chat, /getChatWords\(sw\.on\.languages \? undefined : "en"\)/);
  assert.match(chat, /\(sw\.on\.team \|\| !isPair\)/);
  for (const p of ["team/page.tsx", "team/[id]/page.tsx", "team/manage/page.tsx"]) assert.match(read(`src/app/(member)/messages/${p}`), /on\.team\) return <ChatPaused what="team" \/>/, p);
  for (const p of ["g/[id]/page.tsx", "g/[id]/info/page.tsx", "new-group/page.tsx", "join/[code]/page.tsx"]) assert.match(read(`src/app/(member)/messages/${p}`), /on\.groups\) return <ChatPaused what="groups" \/>/, p);
  assert.match(read("src/lib/unread-count.ts"), /const linked = on\.hub \?/); // other sites' chats left out of the number when "one inbox" is off
  assert.match(read("src/lib/member-shell-data.ts"), /myChatSwitches\(supabase, user\.id\)/);
  assert.match(read("src/app/api/messages/translate/route.ts"), /on\.languages\) return no\("off", 503\)/);
  const room = read("src/components/messages/ChatRoom.tsx");
  assert.match(room, /if \(!useLive\) \{/);
  assert.match(room, /meter\.current\?\.echo\(m\.client_id\)/);
  assert.match(read("src/components/messages/GroupRoom.tsx"), /makeChatMeter\(supabase, "group"/);
  // Reading the switches never uses the server key; the roster row is read with the member's own session.
  const server = read("src/lib/chat-switches-server.ts");
  assert.doesNotMatch(server, /createAdminClient|SERVICE_ROLE/);
  assert.match(server, /from\("chat_pilot_members"\)\.select\("user_id"\)\.eq\("user_id", userId\)/);
});

test("database: additive, row level security on, members never read measuring rows, and a full undo", () => {
  assert.doesNotMatch(sql, /disable row level security/i);
  assert.doesNotMatch(sql, /drop table|drop column|alter table [^;]* rename/i);
  for (const t of ["chat_pilot_members", "chat_pilot_events"]) assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), t);
  assert.match(sql, /create policy chat_pilot_events_admin on public\.chat_pilot_events for select to authenticated using \(public\.is_admin\(\)\)/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*on public\.chat_pilot_(events|members)/);
  // Plain text always sends; only replies and files need Phase 3. Automatic team events never stop a message.
  assert.match(sql, /if new\.reply_to is null and new\.attachment_path is null then return new; end if;/);
  assert.match(sql, /if new\.kind <> 'note' then return new; end if;/);
  for (const t of ["direct_messages", "message_reactions", "group_messages", "group_message_reactions", "business_chat_notes"]) {
    assert.match(sql, new RegExp(`before insert on public\\.${t}`), t);
    assert.match(undo, new RegExp(`drop trigger if exists chat_switch_\\w+ on public\\.${t};`), t);
  }
  assert.match(undo, /create table backup_0073_undo\.chat_pilot_events as select \* from public\.chat_pilot_events;/);
  assert.doesNotMatch(undo, /delete from public\.(direct_messages|group_messages|conversations)/);
  assert.ok(read("supabase/tests/0073-database-tests.sql").includes("a member cannot read their own measuring rows"));
});

test("admin screen: founder and admins only, with the targets and the undo steps", () => {
  const page = read("src/app/admin/chat-launch/page.tsx");
  const actions = read("src/app/admin/chat-launch/actions.ts");
  assert.match(page, /adminContext\(\["super_admin", "admin"\]\)/);
  assert.equal((actions.match(/adminContext\(\["super_admin", "admin"\]\)/g) ?? []).length, 5);  // + the call helper cap (Phase 7 Step 7)
  assert.match(actions, /revalidateTag\("settings"\)/);
  assert.match(actions, /ctx\.audit\("chat_switches"/);
  assert.match(page, /Turn everything back to today/);
  assert.match(page, /Lost messages in the drop-signal test/);
  assert.match(read("src/lib/admin/menu.ts"), /href: "\/admin\/chat-launch"/);
});
