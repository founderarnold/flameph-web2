// FLAME PH Chat Phase 4 (0070): group chats, chapter groups and announcement channels, @mentions, Mentions only,
// leave/remove/block, admin hide and reports. The database rules are tested on a local copy
// (supabase/tests/0070-database-tests.sql, never on the live database); these check the helpers and the wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  GROUP_MAX, canPost, groupErrorCode, groupUnread, insertMention, isInviteCode, mentionParts, mentionQuery, mentionsIn, sortGroups,
} from "../src/lib/group-chats.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sql = read("supabase/migrations/0070_group_chats.sql");

test("reuses the existing groups and adds only new kinds, columns, tables and functions", () => {
  assert.match(sql, /check \(kind in \('industry', 'chapter', 'chat', 'channel'\)\)/);
  assert.match(sql, /alter table public\.group_members\s+add column if not exists role/);
  assert.doesNotMatch(sql, /drop table (?!if exists public\.group)/i);
  assert.doesNotMatch(sql, /disable row level security/i);
  for (const t of ["group_messages", "group_message_reactions", "group_bans"]) assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), t);
  assert.ok(read("supabase/rollback/0070_group_chats_undo.sql").includes("drop table if exists public.group_messages"));
});

test("256 people at most, invite link that admins can turn off, approval for private groups", () => {
  assert.equal(GROUP_MAX, 256);
  assert.match(sql, /if n >= 256 then raise exception 'group_full'/);
  assert.match(sql, /if g\.id is null or not g\.invite_on then raise exception 'invite_off'/);
  assert.match(sql, /case when g\.privacy = 'private' then 'pending' else 'active' end/);
  // The invite code itself is not readable from the table, only through the admin-only function.
  assert.match(sql, /revoke select on public\.community_groups from authenticated/);
  assert.doesNotMatch(sql.match(/grant select \(([^)]*)\)\s+on public\.community_groups/)[1], /invite_code/);
});

test("channels: only admins post; HQ is FLAME PH admins only; chapter officers never get members' private chats", () => {
  assert.match(sql, /g\.kind = 'channel' and my_role not in \('owner', 'admin'\) then raise exception 'admins_only'/);
  assert.match(sql, /channel_chapter from g\) is null then\s+case when public\.is_admin\(\) then 'admin' else 'member' end/);
  // The chapter leader role is used only for kind 'chapter' and chapter channels.
  const fn = sql.slice(sql.indexOf("function public.my_group_role"), sql.indexOf("function public.can_read_group_chat"));
  assert.ok(!/kind from g\) = 'chat'[\s\S]*chapter_leader/.test(fn));
  // Reports from a member's own group go to the admins (no chapter).
  assert.match(sql, /else new\.chapter_id := null; new\.group_id := null; end if;/);
});

test("removed, blocked and left members stop reading at once; messages are live through row level security", () => {
  assert.match(sql, /create policy group_messages_read on public\.group_messages for select to authenticated\s+using \(public\.can_read_group_chat\(group_id\)/);
  assert.match(sql, /not public\.is_blocked_between\(auth\.uid\(\), sender_id\)/);
  assert.match(sql, /alter publication supabase_realtime add table public\.group_messages/);
  assert.doesNotMatch(sql, /add table public\.group_message_reactions/);
  const room = read("src/components/messages/GroupRoom.tsx");
  assert.match(room, /on\("broadcast", \{ event: "removed" \}/);
  assert.match(room, /You&apos;re no longer in this group/);
  assert.match(read("src/app/account/group-chat-actions.ts"), /httpSend\("removed"/);
});

test("the app never reads group chats with the master key", () => {
  const actions = read("src/app/account/group-chat-actions.ts");
  assert.doesNotMatch(actions, /createAdminClient/);
  for (const p of ["src/app/(member)/messages/g/[id]/page.tsx", "src/app/(member)/messages/g/[id]/info/page.tsx", "src/components/messages/GroupRoom.tsx"]) {
    assert.doesNotMatch(read(p), /createAdminClient|service_role/, p);
  }
});

test("phone first: 48px buttons and a 16px write box in the group screen", () => {
  const room = read("src/components/messages/GroupRoom.tsx");
  assert.match(room, /text-\[16px\]/);
  assert.doesNotMatch(room, /min-h-11|min-h-10|min-h-9/);
  assert.match(room, /sticky bottom-\[var\(--bottom-bar\)\]/);
});

test("@mentions: typing, picking and sending", () => {
  assert.equal(mentionQuery("Hi @Ana", 7), "Ana");
  assert.equal(mentionQuery("email a@b.com", 13), null);
  assert.equal(mentionQuery("Hi @", 4), "");
  const put = insertMention("Hi @An", 6, "Ana Cruz");
  assert.equal(put.text, "Hi @Ana Cruz ");
  assert.equal(put.cursor, 13);
  const picked = [{ id: "a", name: "Ana Cruz" }, { id: "b", name: "Ben" }, { id: "me", name: "Me" }];
  assert.deepEqual(mentionsIn("Hi @Ana Cruz and @Me", picked, "me"), ["a"]);
  assert.deepEqual(mentionParts("Thanks @Ana Cruz!", ["Ana Cruz"]), [{ text: "Thanks ", mention: false }, { text: "@Ana Cruz", mention: true }, { text: "!", mention: false }]);
  assert.match(sql, /where u <> me and exists \(select 1 from public\.group_members gm where gm\.group_id = g\.id and gm\.user_id = u and gm\.status = 'active'\)/);
  // Alerts never carry the message text, and "Off" means no alert.
  assert.match(read("src/app/account/group-chat-actions.ts"), /body: "Open FLAME PH to read it\."/);
  assert.match(sql, /gm\.notify <> 'off'/);
});

test("Mentions only and Off change what counts as new", () => {
  const g = { id: "1", kind: "chat", name: "G", privacy: "open", my_role: "member", my_status: "active", last_message_at: "2026-12-22T01:00:00Z", members: 3 };
  assert.equal(groupUnread({ ...g, notify: "all", unread: 5, mentioned: false }), 5);
  assert.equal(groupUnread({ ...g, notify: "mentions", unread: 5, mentioned: false }), 0);
  assert.equal(groupUnread({ ...g, notify: "mentions", unread: 5, mentioned: true }), 1);
  assert.equal(groupUnread({ ...g, notify: "off", unread: 5, mentioned: true }), 0);
  assert.equal(groupUnread({ ...g, my_status: "pending", notify: "all", unread: 5, mentioned: false }), 0);
  const sorted = sortGroups([{ ...g, id: "a", notify: "all", unread: 0, mentioned: false, last_message_at: "2026-12-22T05:00:00Z" }, { ...g, id: "b", notify: "all", unread: 1, mentioned: true }]);
  assert.equal(sorted[0].id, "b");
});

test("who can post, plain-word errors, invite codes", () => {
  assert.equal(canPost("channel", "member"), false);
  assert.equal(canPost("channel", "admin"), true);
  assert.equal(canPost("chat", "member"), true);
  assert.equal(canPost("chat", null), false);
  assert.equal(groupErrorCode("ERROR: group_full"), "group_full");
  assert.equal(groupErrorCode("new row violates check constraint \"group_messages_body_check\""), "message_length");
  assert.equal(groupErrorCode("Could not find the function public.my_group_chats"), "unavailable");
  assert.equal(isInviteCode("abcDEF123_-xyz789012"), true);
  assert.equal(isInviteCode("short"), false);
  assert.equal(isInviteCode("../../etc/passwd-aaaaaaaaaa"), false);
});

test("group chats stay out of the public groups directory and members' cards", () => {
  assert.match(read("src/lib/groups-data.ts"), /\.in\("kind", \["industry", "chapter"\]\)/);
  assert.match(read("src/app/(member)/card/[key]/page.tsx"), /\.in\("community_groups\.kind", \["industry", "chapter"\]\)/);
});
