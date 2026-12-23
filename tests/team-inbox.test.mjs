// FLAME PH Chat Phase 5 (0071): the shared Business inbox. Staff roles and branches, assignment and handover, staff
// notes, labels, follow-ups, quick replies, greeting/away message, quote/order cards and the report. The database rules
// are tested on a local copy (supabase/tests/0071-database-tests.sql, never on the live database); these check the
// helpers and the wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canTakeOver, cleanHours, cleanLabel, eventText, fillReply, followUpDue, inView, labelInfo, matchShortcut, minutesText,
  money, openNow, peopleIn, runsInbox, safeCardUrl, teamErrorCode, teamState, TEAM_ERRORS,
} from "../src/lib/team-inbox.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sql = read("supabase/migrations/0071_team_inbox.sql");
const undo = read("supabase/rollback/0071_team_inbox_undo.sql");
const dbTests = read("supabase/tests/0071-database-tests.sql");

test("additive only, row level security on every new table, and an undo file", () => {
  assert.doesNotMatch(sql, /disable row level security/i);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /drop column/i);
  for (const t of ["business_branches", "business_team_members", "business_chat_notes", "business_saved_replies", "business_inbox_settings", "chat_record_cards"]) {
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), t);
    assert.match(undo, new RegExp(`drop table if exists public\\.${t}`), `undo drops ${t}`);
    assert.match(undo, new RegExp(`backup_0071_undo\\.${t}`), `undo backs up ${t}`);
  }
  assert.match(undo, /alter table public\.conversations add constraint conversations_pair unique/);
  assert.match(undo, /drop trigger if exists chat_card_from_quote on public\.service_quotes/);
});

test("the brief's two tests are in the database tests", () => {
  assert.match(dbTests, /AN AGENT CANNOT OPEN A CHAT THAT ISN'T THEIRS, EVEN BY CHANGING THE LINK/);
  assert.match(dbTests, /STAFF NOTES NEVER REACH THE CUSTOMER/);
  assert.match(dbTests, /^rollback;$/m);
});

test("agents see only chats given to them or their branch; owner and managers see all", () => {
  const fn = sql.match(/function public\.can_see_business_chat[\s\S]*?\$\$;/)[0];
  assert.match(fn, /when 'owner' then true\s+when 'manager' then true/);
  assert.match(fn, /when 'agent' then p_assigned = auth\.uid\(\)/);
  assert.match(fn, /p_branch is not null/);
  assert.match(sql, /create policy conversations_team on public\.conversations for select to authenticated/);
  assert.ok(runsInbox("owner") && runsInbox("manager") && !runsInbox("agent") && !runsInbox(null));
});

test("chat cards: no insert, update or delete for anyone signed in; made only by the record triggers", () => {
  assert.match(sql, /revoke all on public\.chat_record_cards from anon, authenticated;\s*grant select on public\.chat_record_cards to authenticated;/);
  assert.match(sql, /create trigger chat_card_from_quote after insert or update of amount, status on public\.service_quotes/);
  assert.match(sql, /create trigger chat_card_from_record after insert or update of amount, status on public\.transaction_records/);
  assert.equal(safeCardUrl("/requests/abc-123"), "/requests/abc-123");
  assert.equal(safeCardUrl("//evil.example"), null);
  assert.equal(safeCardUrl("https://evil.example"), null);
  assert.equal(safeCardUrl("/x?y=javascript:1"), null);
  assert.equal(money(3250, "PHP"), "₱3,250.00");
  assert.equal(money("0.10"), "₱0.10");
  assert.equal(money(null), "");
});

test("never reads chats with the master key", () => {
  for (const f of ["src/app/account/team-inbox-actions.ts", "src/app/(member)/messages/team/page.tsx", "src/app/(member)/messages/team/[id]/page.tsx", "src/app/(member)/messages/team/manage/page.tsx"]) {
    assert.doesNotMatch(read(f), /createAdminClient|service_role|SERVICE_ROLE/, f);
  }
});

test("labels, follow-ups and views", () => {
  assert.equal(cleanLabel("paid"), "paid");
  assert.equal(cleanLabel("admin"), null);
  assert.equal(labelInfo(null).label, "New");
  const me = "u1";
  const base = { id: "c", member_a: "x", member_b: "y", created_at: "", last_message_at: null, last_sender_id: null, last_preview: null, a_read_at: null, b_read_at: null, business_id: "b", customer_id: "x", assigned_at: null };
  assert.ok(inView({ ...base, assigned_to: me, label: "quoted" }, "mine", me));
  assert.ok(!inView({ ...base, assigned_to: me, label: "done" }, "mine", me));
  assert.ok(inView({ ...base, assigned_to: null, label: "done" }, "done", me));
  assert.ok(inView({ ...base, assigned_to: null, label: "new", follow_up_at: "2030-01-01T00:00:00Z" }, "follow", me));
  const now = Date.parse("2026-12-23T00:00:00Z");
  assert.ok(followUpDue({ follow_up_at: "2026-12-23T20:00:00Z" }, now));
  assert.ok(!followUpDue({ follow_up_at: "2026-12-25T00:00:00Z" }, now));
  assert.notEqual(teamState({ assigned_to: "a", label: "new" }), teamState({ assigned_to: "a", label: "paid" }));
});

test("take over: managers any time, agents after 15 quiet minutes", () => {
  const c = { assigned_to: "other", assigned_at: "2026-12-23T00:00:00Z" };
  const t0 = Date.parse("2026-12-23T00:10:00Z");
  assert.ok(canTakeOver("manager", c, null, "me", t0));
  assert.ok(!canTakeOver("agent", c, null, "me", t0));
  assert.ok(canTakeOver("agent", c, null, "me", Date.parse("2026-12-23T00:16:00Z")));
  assert.ok(!canTakeOver("agent", c, "2026-12-23T00:14:00Z", "me", Date.parse("2026-12-23T00:16:00Z")));
});

test("event text keeps times with colons and names people by id", () => {
  const names = new Map([["11111111-1111-4111-8111-111111111111", "Ana"], ["22222222-2222-4222-8222-222222222222", "Ben"]]);
  assert.equal(eventText({ author_id: "11111111-1111-4111-8111-111111111111", body: "handed this chat over:22222222-2222-4222-8222-222222222222" }, "me", names), "Ana handed this chat over to Ben");
  assert.equal(eventText({ author_id: "11111111-1111-4111-8111-111111111111", body: "set a follow-up for Dec 23, 02:30 PM" }, "me", names), "Ana set a follow-up for Dec 23, 02:30 PM");
  assert.deepEqual(peopleIn({ assigned_to: null, customer_id: "c" }, [{ author_id: "a", body: "set a follow-up for Dec 23, 02:30 PM" }], [], null).sort(), ["a", "c"]);
});

test("quick replies: /shortcut suggestions and {name}", () => {
  const r = [{ id: "1", title: "Price", body: "Hi {name}! ₱650", shortcut: "/price" }, { id: "2", title: "Pickup", body: "x", shortcut: "/pickup" }, { id: "3", title: "No", body: "y", shortcut: null }];
  assert.deepEqual(matchShortcut("/p", r).map((x) => x.id), ["2", "1"]);
  assert.deepEqual(matchShortcut("/price", r).map((x) => x.id), ["1"]);
  assert.deepEqual(matchShortcut("hello /p", r), []);
  assert.equal(fillReply(r[0].body, "Maria Santos"), "Hi Maria! ₱650");
  assert.match(sql, /sc !~ '\^\/\[a-z0-9-\]\{1,20\}\$' then raise exception 'bad_shortcut'/);
});

test("opening hours: Manila time, same rule as the database", () => {
  assert.deepEqual(cleanHours({ mon: ["08:00", "17:00"], tue: ["17:00", "08:00"], wed: ["25:00", "26:00"], thu: ["09:00", "24:00"], fri: null }), { mon: ["08:00", "17:00"], thu: ["09:00", "24:00"] });
  const h = { mon: ["08:00", "17:00"] };
  assert.ok(openNow(h, new Date("2026-12-21T02:00:00Z")));    // Monday 10 AM in Manila
  assert.ok(!openNow(h, new Date("2026-12-21T10:00:00Z")));   // Monday 6 PM
  assert.ok(!openNow(h, new Date("2026-12-22T02:00:00Z")));   // Tuesday: no hours
  assert.ok(openNow({}, new Date()));                         // no hours saved: never "away"
  assert.match(sql, /p_at at time zone 'Asia\/Manila'/);
});

test("greeting and away messages are made by the database only", () => {
  assert.match(sql, /if pg_trigger_depth\(\) < 2 then raise exception 'not_found'/);
  assert.match(sql, /m\.auto_kind = 'away' and m\.created_at > now\(\) - interval '12 hours'/);
  assert.doesNotMatch(sql, /grant (insert|update)[^;]*auto_kind/);
});

test("report: owner and managers only, honest when empty", () => {
  assert.match(sql.match(/function public\.business_inbox_report[\s\S]*?end \$\$;/)[0], /not in \('owner', 'manager'\) then raise exception 'not_allowed'/);
  assert.equal(minutesText(null), "No replies yet");
  assert.equal(minutesText(4.5), "4.5 min");
  assert.equal(minutesText(5), "5 min");
  assert.equal(minutesText(80), "1 h 20 min");
});

test("every database error code has plain words", () => {
  const codes = new Set([...sql.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]));
  for (const c of codes) {
    if (["not_signed_in", "not_active_member", "moderator_mute", "new_conversation_limit", "not_available", "attachment_missing"].includes(c)) continue; // shared chat errors (MSG_ERRORS)
    assert.ok(TEAM_ERRORS[c], `missing words for ${c}`);
  }
  assert.equal(teamErrorCode("ERROR: shortcut_taken"), "shortcut_taken");
  assert.equal(teamErrorCode('Could not find the function public.route_business_chat'), "unavailable");
});

test("customers see the first name of the staff member who replied (owner's choice, 23 Dec 2026)", () => {
  const page = read("src/app/(member)/messages/[id]/page.tsx");
  assert.match(page, /senderNames=\{business \? senderNames : undefined\}/);
  assert.match(page, /firstName\(staffCards\.get\(x\)\?\.name\)/);
  const room = read("src/components/messages/ChatRoom.tsx");
  assert.match(room, /!side \? props\.senderNames\?\.\[m\.sender_id\]/);
});
