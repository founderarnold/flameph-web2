\set ON_ERROR_STOP 1
-- 0070 database tests: group chats, announcement channels, @mentions, leave/remove/block, admin hide, reports.
-- Run on a LOCAL copy built from migrations 0001-0070, never on the live database. One transaction, rolled back.
-- People (ids ...0070xN):
--   O owns a private group chat, A is its admin, M is a member, P asks to join, S is a stranger.
--   L leads the Batangas chapter; C is a Batangas member (profile chapter); H is a FLAME PH admin (HQ).

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-0000000070' || x)::uuid, x || '70@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['a1','a2','a3','a4','a5','a6','a7','a8']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-0000000070a%';
-- a1 O, a2 A, a3 M, a4 P, a5 S, a6 L, a7 C, a8 H
insert into public.chapters (id, name, slug, published, status) values ('00000000-0000-0000-0000-00000000c070', 'Batangas Test', 'batangas-test-70', true, 'active');
insert into public.roles (user_id, role, chapter_id) values ('00000000-0000-0000-0000-0000000070a6', 'chapter_leader', '00000000-0000-0000-0000-00000000c070');
insert into public.roles (user_id, role) values ('00000000-0000-0000-0000-0000000070a8', 'admin');
update public.profiles set chapter_id = '00000000-0000-0000-0000-00000000c070' where id in ('00000000-0000-0000-0000-0000000070a7', '00000000-0000-0000-0000-0000000070a6');

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000070' || u, true); $$;
create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000070' || u)::uuid $$;

-- Existing groups keep working the same way.
select pg_temp.ok((select count(*) from public.group_members where role <> 'member' or status <> 'active' or notify <> 'all') = 0, 'existing members are plain, active members');
select pg_temp.ok((select count(*) from public.community_groups where kind = 'channel' and channel_chapter is null) = 1, 'one HQ channel');
select pg_temp.ok(exists (select 1 from public.community_groups where channel_chapter = '00000000-0000-0000-0000-00000000c070') is false, 'chapter made after the update has no channel yet');

set local role authenticated;

-- 1. O makes a private group; A joins with the invite and is approved; O makes A an admin.
select pg_temp.as_user('a1');
select set_config('t.g', public.create_group_chat('Batangas coffee sellers', true, 'Prices and orders')::text, true);
select set_config('t.code', public.group_invite_code(current_setting('t.g')::uuid), true);
select pg_temp.ok(length(current_setting('t.code')) >= 16, 'owner sees the invite code');
select pg_temp.ok(pg_temp.fails($$select invite_code from public.community_groups$$), 'invite codes cannot be read from the table');
select pg_temp.as_user('a2');
select pg_temp.ok((select count(*) from public.community_groups where id = current_setting('t.g')::uuid) = 0, 'a private group chat is not listed to outsiders');
select pg_temp.ok((select name from public.group_by_invite(current_setting('t.code'))) = 'Batangas coffee sellers', 'the invite link shows the group name');
select pg_temp.ok(public.join_group_by_invite(current_setting('t.code')) = 'pending', 'private group: joining waits for approval');
select pg_temp.ok(pg_temp.fails($$insert into public.group_messages (group_id, body) values (current_setting('t.g')::uuid, 'hello')$$), 'pending member cannot write');
select pg_temp.ok((select count(*) from public.group_members where group_id = current_setting('t.g')::uuid) = 1, 'pending member sees only their own row');
select pg_temp.ok(pg_temp.fails($$select public.decide_group_request(current_setting('t.g')::uuid, pg_temp.uid('a2'), true)$$), 'cannot approve yourself');
select pg_temp.as_user('a1');
select public.decide_group_request(current_setting('t.g')::uuid, pg_temp.uid('a2'), true);
select public.set_group_role(current_setting('t.g')::uuid, pg_temp.uid('a2'), true);
select pg_temp.as_user('a3');
select public.join_group_by_invite(current_setting('t.code'));
select pg_temp.as_user('a2');
select public.decide_group_request(current_setting('t.g')::uuid, pg_temp.uid('a3'), true);
select pg_temp.ok((select role from public.group_members where group_id = current_setting('t.g')::uuid and user_id = pg_temp.uid('a3')) = 'member', 'admin approved M as a member');
select pg_temp.as_user('a3');
select pg_temp.ok(pg_temp.fails($$select public.set_group_role(current_setting('t.g')::uuid, pg_temp.uid('a3'), true)$$), 'a member cannot make themselves admin');
select pg_temp.ok(pg_temp.fails($$insert into public.group_members (group_id, user_id) values (current_setting('t.g')::uuid, pg_temp.uid('a5'))$$), 'nobody can add rows to a group chat directly');
select pg_temp.ok(pg_temp.fails($$update public.group_members set role = 'owner' where user_id = pg_temp.uid('a3')$$), 'roles change only through the functions');

-- 2. Messages, mentions and Mentions only.
select pg_temp.as_user('a1');
insert into public.group_messages (group_id, body, mentions) values (current_setting('t.g')::uuid, 'Welcome @Member a3!', array[pg_temp.uid('a3'), pg_temp.uid('a5'), pg_temp.uid('a1')]);
select pg_temp.ok((select mentions = array[pg_temp.uid('a3')] from public.group_messages where body like 'Welcome%'), 'mentions keep only members of the group (not strangers or yourself)');
reset role;
select pg_temp.ok((select count(*) from public.member_notifications where user_id = '00000000-0000-0000-0000-0000000070a3' and url like '/messages/g/%') = 1, 'mentioned member got an alert');
select pg_temp.ok((select count(*) from public.member_notifications where user_id = '00000000-0000-0000-0000-0000000070a5') = 0, 'stranger got no alert');
set local role authenticated;
select pg_temp.as_user('a3');
select pg_temp.ok((select unread = 1 and mentioned from public.my_group_chats() where id = current_setting('t.g')::uuid), 'list shows 1 unread with a mention');
select public.set_group_notify(current_setting('t.g')::uuid, 'mentions');
select pg_temp.ok((select notify from public.my_group_chats() where id = current_setting('t.g')::uuid) = 'mentions', 'Mentions only saved');
select public.mark_group_read(current_setting('t.g')::uuid);
select pg_temp.ok((select unread from public.my_group_chats() where id = current_setting('t.g')::uuid) = 0, 'read');
insert into public.group_messages (group_id, body) values (current_setting('t.g')::uuid, 'Hi everyone, beans at 450 per kilo');
select public.react_group_message((select id from public.group_messages where body like 'Welcome%'), '👍');
select pg_temp.ok(pg_temp.fails($$select public.react_group_message((select id from public.group_messages where body like 'Welcome%'), '💩')$$), 'emoji outside the list refused');

-- 3. Strangers see nothing.
select pg_temp.as_user('a5');
select pg_temp.ok((select count(*) from public.group_messages where group_id = current_setting('t.g')::uuid) = 0, 'stranger reads no messages');
select pg_temp.ok((select count(*) from public.group_message_reactions) = 0, 'stranger reads no reactions');
select pg_temp.ok((select count(*) from public.group_chat_members(current_setting('t.g')::uuid)) = 0, 'stranger sees no member list');
select pg_temp.ok(pg_temp.fails($$insert into public.group_messages (group_id, body) values (current_setting('t.g')::uuid, 'spam')$$), 'stranger cannot write');

-- 4. Admin hides a message; removed and blocked members stop reading at once.
select pg_temp.as_user('a2');
select public.hide_group_message((select id from public.group_messages where body like 'Hi everyone%'));
select pg_temp.ok((select hidden_at is not null from public.group_messages where body like 'Hi everyone%'), 'group admin hid a message');
select pg_temp.as_user('a3');
select pg_temp.ok(pg_temp.fails($$select public.hide_group_message((select id from public.group_messages where body like 'Welcome%'))$$), 'a member cannot hide');
select pg_temp.ok((select count(*) from public.group_messages where group_id = current_setting('t.g')::uuid) = 2, 'M reads the group before removal');
select pg_temp.as_user('a2');
select pg_temp.ok(pg_temp.fails($$select public.remove_group_member(current_setting('t.g')::uuid, pg_temp.uid('a1'))$$), 'nobody can remove the owner');
select public.remove_group_member(current_setting('t.g')::uuid, pg_temp.uid('a3'), true);
select pg_temp.as_user('a1');
insert into public.group_messages (group_id, body) values (current_setting('t.g')::uuid, 'Message after M was removed');
select pg_temp.as_user('a3');
select pg_temp.ok((select count(*) from public.group_messages where group_id = current_setting('t.g')::uuid) = 0, 'removed member reads nothing, including the new message');
select pg_temp.ok(not public.can_use_group_channel('group:' || current_setting('t.g')), 'removed member is shut out of the live channel');
select pg_temp.ok(pg_temp.fails($$select public.join_group_by_invite(current_setting('t.code'))$$), 'blocked member cannot come back with the link');
select pg_temp.ok((select count(*) from public.my_group_chats() where id = current_setting('t.g')::uuid) = 0, 'group gone from the removed member''s list');

-- Personal blocks: A blocks O; A no longer sees O's messages.
select pg_temp.as_user('a2');
insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('a2'), pg_temp.uid('a1'));
select pg_temp.ok((select count(*) from public.group_messages where sender_id = pg_temp.uid('a1')) = 0, 'blocked member''s messages are hidden from the blocker');
delete from public.member_blocks where blocker_id = pg_temp.uid('a2');

-- 5. Invite link off, new link, group full at 256, owner leaves.
select pg_temp.as_user('a1');
select public.set_group_invite(current_setting('t.g')::uuid, false);
select pg_temp.as_user('a4');
select pg_temp.ok((select count(*) from public.group_by_invite(current_setting('t.code'))) = 0, 'turned-off link shows nothing');
select pg_temp.ok(pg_temp.fails($$select public.join_group_by_invite(current_setting('t.code'))$$), 'turned-off link cannot be used');
select pg_temp.as_user('a1');
select set_config('t.code2', public.set_group_invite(current_setting('t.g')::uuid, true, true), true);
select pg_temp.ok(current_setting('t.code2') <> current_setting('t.code'), 'a new link replaces the old one');
select pg_temp.as_user('a4');
select pg_temp.ok(pg_temp.fails($$select public.join_group_by_invite(current_setting('t.code'))$$), 'the old link no longer works');
select pg_temp.as_user('a1');
select public.leave_group_chat(current_setting('t.g')::uuid);
select pg_temp.as_user('a2');
select pg_temp.ok(public.my_group_role(current_setting('t.g')::uuid) = 'owner', 'the admin became owner when the owner left');
select pg_temp.ok(pg_temp.fails($$delete from public.group_members where user_id = pg_temp.uid('a2') and group_id = current_setting('t.g')::uuid$$) or exists (select 1 from public.group_members where user_id = pg_temp.uid('a2') and group_id = current_setting('t.g')::uuid), 'the owner cannot slip out with a plain delete');

-- 6. Chapter channel and HQ channel: only admins post; members read and react.
select pg_temp.as_user('a7');
select pg_temp.ok(pg_temp.fails($$select public.open_chapter_channel('00000000-0000-0000-0000-00000000c070')$$), 'a member cannot open a chapter channel');
select pg_temp.as_user('a6');
select set_config('t.ch', public.open_chapter_channel('00000000-0000-0000-0000-00000000c070')::text, true);
insert into public.group_messages (group_id, body) values (current_setting('t.ch')::uuid, 'Chapter meeting on Friday 6 PM');
select pg_temp.as_user('a7');
select pg_temp.ok((select count(*) from public.group_messages where group_id = current_setting('t.ch')::uuid) = 1, 'chapter member reads the chapter announcement');
select pg_temp.ok(pg_temp.fails($$insert into public.group_messages (group_id, body) values (current_setting('t.ch')::uuid, 'me too')$$), 'members cannot post in a channel');
select public.react_group_message((select id from public.group_messages where group_id = current_setting('t.ch')::uuid), '🔥');
select public.set_group_notify(current_setting('t.ch')::uuid, 'off');
select pg_temp.as_user('a5');
select pg_temp.ok((select count(*) from public.group_messages where group_id = current_setting('t.ch')::uuid) = 0, 'someone outside the chapter does not read it');
select set_config('t.hq', (select id::text from public.community_groups where kind = 'channel' and channel_chapter is null), true);
select pg_temp.ok(pg_temp.fails($$insert into public.group_messages (group_id, body) values (current_setting('t.hq')::uuid, 'fake HQ news')$$), 'a member cannot post as HQ');
select pg_temp.as_user('a6');
select pg_temp.ok(pg_temp.fails($$insert into public.group_messages (group_id, body) values (current_setting('t.hq')::uuid, 'chapter head posting HQ')$$), 'a chapter leader cannot post as HQ');
select pg_temp.as_user('a8');
insert into public.group_messages (group_id, body) values (current_setting('t.hq')::uuid, 'FLAME PH HQ: new chat features are here');
select pg_temp.as_user('a5');
select pg_temp.ok((select count(*) from public.group_messages where group_id = current_setting('t.hq')::uuid) = 1, 'every member reads the HQ announcement');
select pg_temp.ok((select unread from public.my_group_chats() where id = current_setting('t.hq')::uuid) = 1, 'HQ announcement shows as unread');

-- 7. Chapter group chat: the leader moderates it; officers never see private group chats.
select set_config('t.cg', public.join_group('chapter-batangas-test-70')::text, true);
insert into public.group_messages (group_id, body) values (current_setting('t.cg')::uuid, 'Hello Batangas chapter');
select pg_temp.as_user('a6');
select pg_temp.ok(public.my_group_role(current_setting('t.cg')::uuid) = 'admin', 'chapter leader is admin of the chapter group');
select pg_temp.ok((select count(*) from public.group_messages where group_id = current_setting('t.g')::uuid) = 0, 'chapter leader cannot read a member''s private group chat');
select pg_temp.ok(public.my_group_role(current_setting('t.g')::uuid) is null, 'chapter leader has no role in a member''s group chat');
select pg_temp.as_user('a7');
insert into public.moderation_reports (target_type, target_id, reason) values ('group_message', (select id from public.group_messages where body = 'Hello Batangas chapter'), 'spam');
select pg_temp.as_user('a2');
insert into public.moderation_reports (target_type, target_id, reason) values ('group_message', (select id from public.group_messages where body = 'Message after M was removed'), 'harassment');
select pg_temp.as_user('a5');
select pg_temp.ok(pg_temp.fails($$insert into public.moderation_reports (target_type, target_id, reason) values ('group_message', (select id from public.group_messages where body like 'Welcome%' limit 1), 'spam')$$), 'cannot report a message you cannot read');
select pg_temp.as_user('a6');
select pg_temp.ok((select count(*) from public.moderation_reports where target_type = 'group_message') = 1, 'chapter leader sees only the chapter group''s report');
select pg_temp.ok((select preview like 'Group message in%' from public.report_previews(array(select id from public.moderation_reports where target_type = 'group_message'))), 'chapter leader sees the reported message');
select public.moderate((select id from public.moderation_reports where target_type = 'group_message'), 'hide_in_group');
select pg_temp.ok((select hidden_at is not null from public.group_messages where body = 'Hello Batangas chapter'), 'hidden from the chapter queue');
select pg_temp.as_user('a8');
select pg_temp.ok((select escalation_reason from public.moderation_reports where target_type = 'group_message' and reason = 'harassment') = 'no_chapter', 'a private group''s report goes straight to the admins');
select pg_temp.as_user('a1');
select pg_temp.ok(pg_temp.fails($$select public.remove_group_message((select id from public.group_messages where body = 'Message after M was removed'))$$), 'cannot remove a message while it is reported');

-- 8. Edit window and remove.
select pg_temp.as_user('a8');
select public.edit_group_message((select id from public.group_messages where group_id = current_setting('t.hq')::uuid), 'FLAME PH HQ: new chat features are live');
select pg_temp.ok((select edited_at is not null from public.group_messages where group_id = current_setting('t.hq')::uuid), 'sender edited within 15 minutes');
select pg_temp.as_user('a5');
select pg_temp.ok(pg_temp.fails($$select public.edit_group_message((select id from public.group_messages where group_id = current_setting('t.hq')::uuid), 'hacked')$$), 'others cannot edit');
reset role;

-- 9. Group full at 256.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000071' || lpad(n::text, 4, '0'))::uuid, 'bulk' || n || '@x.test', now(), '{}', now() - interval '30 days' from generate_series(1, 260) n;
update public.profiles set status = 'active', full_name = 'Bulk ' || right(id::text, 4) where id::text like '00000000-0000-0000-0000-00000071%';
insert into public.group_members (group_id, user_id, role, status)
select current_setting('t.g')::uuid, ('00000000-0000-0000-0000-00000071' || lpad(n::text, 4, '0'))::uuid, 'member', 'active' from generate_series(1, 255) n;
set local role authenticated;
select pg_temp.as_user('a4');
select pg_temp.ok(pg_temp.fails($$select public.join_group_by_invite(current_setting('t.code2'))$$), 'a group of 256 is full');
reset role;

-- Signed-out visitors get nothing.
set local role anon;
select pg_temp.ok(pg_temp.fails($$select * from public.group_messages$$), 'visitors cannot read group messages');
select pg_temp.ok(pg_temp.fails($$select * from public.my_group_chats()$$), 'visitors cannot list group chats');
select pg_temp.ok(pg_temp.fails($$select public.create_group_chat('x')$$), 'visitors cannot make groups');
reset role;

select 'ALL 0070 CHECKS PASSED' as result;
rollback;
