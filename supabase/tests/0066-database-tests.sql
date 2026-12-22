\set ON_ERROR_STOP 1
-- 0066 database tests: instant messages. Run on a LOCAL copy built from migrations 0001-0066, never on the live
-- database. Everything runs in one transaction and is rolled back.
-- People: A and B talk. C is outside the conversation. X blocked A.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at) values
 ('00000000-0000-0000-0000-0000000066a1', 'a66@x.test', now(), '{}', now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000066a2', 'b66@x.test', now(), '{}', now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000066a3', 'c66@x.test', now(), '{}', now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000066a9', 'x66@x.test', now(), '{}', now() - interval '30 days');
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-0000000066a%';

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000066a1', true);
select set_config('t.conv', public.start_conversation('00000000-0000-0000-0000-0000000066a2')::text, true);
select set_config('t.conv9', (select public.start_conversation('00000000-0000-0000-0000-0000000066a9'))::text, true);

-- 1. Same client id twice: one message.
insert into public.direct_messages (conversation_id, body, client_id) values (current_setting('t.conv')::uuid, 'Hello', '11111111-1111-4111-8111-111111111111');
select pg_temp.ok(pg_temp.fails(format($$insert into public.direct_messages (conversation_id, body, client_id) values (%L, 'Hello', '11111111-1111-4111-8111-111111111111')$$, current_setting('t.conv'))), 'a retry with the same client id is refused');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.conv')::uuid) = 1, 'only one message saved');
insert into public.direct_messages (conversation_id, body) values (current_setting('t.conv')::uuid, 'No client id still works');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.conv')::uuid) = 2, 'plain form send (no client id) still works');

-- 2. Typing channel: only the two members.
select set_config('realtime.topic', 'conversation:' || current_setting('t.conv'), true);
select pg_temp.ok(public.can_use_conversation_channel(realtime.topic()), 'A may join the typing channel');
insert into realtime.messages (topic, extension, event, payload, private) values (realtime.topic(), 'broadcast', 'typing', '{}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000066a2', true);
select pg_temp.ok(public.can_use_conversation_channel(realtime.topic()), 'B may join the typing channel');
select pg_temp.ok((select count(*) from realtime.messages) = 1, 'B can read the typing event');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000066a3', true);
select pg_temp.ok(not public.can_use_conversation_channel(realtime.topic()), 'C may not join');
select pg_temp.ok((select count(*) from realtime.messages) = 0, 'C reads no typing event');
select pg_temp.ok(pg_temp.fails($$insert into realtime.messages (topic, extension, event, payload, private) values (realtime.topic(), 'broadcast', 'typing', '{}', true)$$), 'C cannot send on it');
select pg_temp.ok(not public.can_use_conversation_channel('conversation:not-a-uuid'), 'bad topic refused');
select pg_temp.ok(not public.can_use_conversation_channel('other:' || current_setting('t.conv')), 'other topic names refused');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.conv')::uuid) = 0, 'C still reads no messages');

-- 3. Blocked: the channel closes for both.
reset role;
insert into public.member_blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000066a9', '00000000-0000-0000-0000-0000000066a1');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000066a1', true);
select pg_temp.ok(not public.can_use_conversation_channel('conversation:' || current_setting('t.conv9')), 'no typing channel once blocked');

-- 4. Alert text choice: off by default, member can turn it on for themselves only.
insert into public.notification_prefs (user_id) values ('00000000-0000-0000-0000-0000000066a1');
select pg_temp.ok((select messages_preview from public.notification_prefs where user_id = '00000000-0000-0000-0000-0000000066a1') = false, 'message text in alerts is off by default');
update public.notification_prefs set messages_preview = true where user_id = '00000000-0000-0000-0000-0000000066a1';
select pg_temp.ok((select messages_preview from public.notification_prefs where user_id = '00000000-0000-0000-0000-0000000066a1'), 'member turns it on');

reset role;
select pg_temp.ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'direct_messages'), 'messages are published for live updates');
rollback;
