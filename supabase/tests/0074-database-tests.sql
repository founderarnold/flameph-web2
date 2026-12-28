\set ON_ERROR_STOP 1
-- 0074 database tests: call switches and call history. Proves the call switches start off, the higher-tier ones can't
-- be turned on, the chat phase switches still work as before, each person sees only their own calls, nobody can write
-- call rows from the website, the server key can't read them, and no chat or message is touched.
-- Run on a LOCAL copy built from migrations 0001-0074, never on the live database. One transaction, rolled back.
-- People (ids ...0074dN):
--   d1 caller   d2 the person called (d1 and d2 chat)   d3 a stranger   d4 admin   d5 pilot member

begin;

-- True once 0080 (paid video and group call rules) is in this copy; a few lock checks read differently after it.
create or replace function pg_temp.has0080() returns boolean language sql security definer as $$ select exists (select 1 from public.settings where key = 'paid_call_rules') $$;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-0000000074' || x)::uuid, x || '74@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['d1','d2','d3','d4','d5']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-0000000074d%';
insert into public.roles (user_id, role) values ('00000000-0000-0000-0000-0000000074d4', 'admin');
insert into public.chat_pilot_members (user_id, site, place) values ('00000000-0000-0000-0000-0000000074d5', 'flameph', 'FLAME Batangas chapter');

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.refused(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then
  if position(code in sqlerrm) = 0 then raise notice 'expected % but got: %', code, sqlerrm; end if;
  return position(code in sqlerrm) > 0; end $$;
create or replace function pg_temp.works(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return true; exception when others then raise notice 'unexpected: %', sqlerrm; return false; end $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when u = '' then '' else '00000000-0000-0000-0000-0000000074' || u end, true); $$;
create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000074' || u)::uuid $$;
create or replace function pg_temp.set_switch(n text, v text) returns void language sql as $$
  update public.settings set value = jsonb_set(value, array[n], to_jsonb(v)) where key = 'chat_switches'; $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- d1 and d2 have a chat; d3 chats with nobody here.
set local role authenticated;
select pg_temp.as_user('d1');
select set_config('t.c12', public.start_conversation(pg_temp.uid('d2'))::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.c12')::uuid, 'Pwede ba tayong mag-usap mamaya?');
select pg_temp.as_user('d2');   -- d2 answers, so the chat is accepted by both (0075 needs that before a call)
insert into public.direct_messages (conversation_id, body) values (current_setting('t.c12')::uuid, 'Sige, mamayang hapon.');
reset role;
select set_config('t.msgs_before', (select count(*)::text from public.direct_messages), true);
select set_config('t.convs_before', (select count(*)::text from public.conversations), true);

-- 0. Starting point.
select pg_temp.ok((select value ->> 'voice_calls' = 'off' and value ->> 'call_relay' = 'off'
                       and value ->> 'video_calls' = 'off' and value ->> 'group_calls' = 'off'
                    from public.settings where key = 'chat_switches'), 'the four call switches start off');
select pg_temp.ok((select value ->> 'live' = 'everyone' and value ->> 'groups' = 'everyone' and value ->> 'metrics' = 'off'
                    from public.settings where key = 'chat_switches'), 'the chat phase switches are unchanged');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.calls'::regclass), 'row level security is on for call history');
select pg_temp.ok(not has_table_privilege('anon', 'public.calls', 'select,insert,update,delete'), 'visitors have no rights on call history');
select pg_temp.ok(not has_table_privilege('service_role', 'public.calls', 'select,insert,update,delete'), 'the server key has no rights on call history');
select pg_temp.ok(has_table_privilege('authenticated', 'public.calls', 'select')
              and not has_table_privilege('authenticated', 'public.calls', 'insert,update,delete'), 'members can only read (their own) call history');
select pg_temp.ok(not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'calls'
                              and column_name ~ '(ip|addr|audio|record|transcript|phone|sdp|candidate)'), 'call history has no address, sound or phone columns');

-- 1. The switch check.
set local role authenticated;
select pg_temp.as_user('d1');
select pg_temp.ok(not public.chat_switch_on('voice_calls') and not public.chat_switch_on('call_relay')
              and not public.chat_switch_on('video_calls') and not public.chat_switch_on('group_calls'), 'every call switch is off for a member');
select pg_temp.ok(public.chat_switch_on('groups') and public.chat_switch_on('comforts') and not public.chat_switch_on('metrics'), 'chat phases still default as in 0073');
select pg_temp.ok((select count(*) from jsonb_object_keys(public.my_chat_switches())) = 11
              and (public.my_chat_switches() ->> 'voice_calls')::boolean = false, 'my_chat_switches lists the 11 switches');
reset role;
update public.settings set value = value - 'voice_calls' where key = 'chat_switches';
select pg_temp.ok(public.chat_switch_mode('voice_calls') = 'off', 'a missing call switch counts as off');
select pg_temp.set_switch('voice_calls', 'maybe');
select pg_temp.ok(public.chat_switch_mode('voice_calls') = 'off', 'an odd call switch value counts as off');
select pg_temp.set_switch('video_calls', 'everyone'); select pg_temp.set_switch('group_calls', 'pilot');
-- Before 0080 both are locked off. From 0080 (paid members, Step 15) "everyone" reads as "paid" and "pilot" stays "pilot".
select pg_temp.ok(case when pg_temp.has0080()
    then public.chat_switch_mode('video_calls') = 'paid' and public.chat_switch_mode('group_calls') = 'pilot'
    else public.chat_switch_mode('video_calls') = 'off' and public.chat_switch_mode('group_calls') = 'off' end,
  'video and group calls stay off even if the row says otherwise (locked; from 0080: only paid members, never everyone)');
select pg_temp.set_switch('voice_calls', 'pilot');
set local role authenticated;
select pg_temp.as_user('d5');
select pg_temp.ok(public.chat_switch_on('voice_calls') and not public.chat_switch_on('video_calls'), 'pilot: voice on for a pilot member, video still locked');
select pg_temp.as_user('d1');
select pg_temp.ok(not public.chat_switch_on('voice_calls'), 'pilot: voice off for someone outside the pilot');
reset role;

-- 2. Nobody can write call rows from the website.
set local role authenticated;
select pg_temp.as_user('d1');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values
  (current_setting('t.c12')::uuid, auth.uid(), '00000000-0000-0000-0000-0000000074d2')$$, 'permission denied'), 'a member cannot add a call row directly');
reset role;

-- 3. The database checks on a new call (written by the database owner, as later steps' checked functions will).
select pg_temp.set_switch('voice_calls', 'off');
select pg_temp.as_user('d1');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values
  (current_setting('t.c12')::uuid, '00000000-0000-0000-0000-0000000074d1', '00000000-0000-0000-0000-0000000074d2')$$, 'feature_paused'), 'a call is refused while voice calls are off');
select pg_temp.set_switch('voice_calls', 'everyone');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id, kind) values
  (current_setting('t.c12')::uuid, '00000000-0000-0000-0000-0000000074d1', '00000000-0000-0000-0000-0000000074d2', 'video')$$, case when pg_temp.has0080() then 'call_not_paid' else 'feature_paused' end), 'a video call is refused (locked; from 0080: refused for a Free member)');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values
  (current_setting('t.c12')::uuid, '00000000-0000-0000-0000-0000000074d1', '00000000-0000-0000-0000-0000000074d3')$$, 'call_not_in_chat'), 'a call to someone outside that chat is refused');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values
  (current_setting('t.c12')::uuid, '00000000-0000-0000-0000-0000000074d1', '00000000-0000-0000-0000-0000000074d1')$$, 'call_not_in_chat'), 'calling yourself is refused');
select pg_temp.ok(pg_temp.works($$insert into public.calls (id, conversation_id, caller_id, callee_id, status, answered_at, ended_at, end_reason, route, started_at) values
  ('00000000-0000-0000-0000-0000000074e1', current_setting('t.c12')::uuid, '00000000-0000-0000-0000-0000000074d1', '00000000-0000-0000-0000-0000000074d2',
   'ended', '2026-12-24 10:00:05+08', '2026-12-24 10:04:35+08', 'completed', 'direct', '2026-12-24 10:00:00+08')$$), 'a voice call between the two chat members is saved while voice calls are on');
select pg_temp.as_user('d2');   -- 0075: a call is written for its caller
select pg_temp.ok(pg_temp.works($$insert into public.calls (id, conversation_id, caller_id, callee_id, status, ended_at, end_reason, started_at) values
  ('00000000-0000-0000-0000-0000000074e2', current_setting('t.c12')::uuid, '00000000-0000-0000-0000-0000000074d2', '00000000-0000-0000-0000-0000000074d1',
   'ended', '2026-12-24 11:00:30+08', 'missed', '2026-12-24 11:00:00+08')$$), 'a missed call the other way is saved');
select pg_temp.as_user('d1');
select pg_temp.ok((select duration_seconds from public.calls where id = '00000000-0000-0000-0000-0000000074e1') = 270, 'call length is worked out by the database (4 min 30 s)');
select pg_temp.ok((select duration_seconds from public.calls where id = '00000000-0000-0000-0000-0000000074e2') is null, 'a missed call has no length');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id, status, ended_at) values
  (current_setting('t.c12')::uuid, '00000000-0000-0000-0000-0000000074d1', '00000000-0000-0000-0000-0000000074d2', 'ended', now())$$, 'check'), 'an ended call must say how it ended');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id, route) values
  (current_setting('t.c12')::uuid, '00000000-0000-0000-0000-0000000074d1', '00000000-0000-0000-0000-0000000074d2', '203.0.113.9')$$, 'check'), 'route can only be direct or relay (no addresses)');
select pg_temp.as_user('');

-- 4. Who can read call history.
set local role authenticated;
select pg_temp.as_user('d1');
select pg_temp.ok((select count(*) from public.calls) = 2, 'the caller sees both calls in their chat');
select pg_temp.as_user('d2');
select pg_temp.ok((select count(*) from public.calls) = 2, 'the other person sees them too');
select pg_temp.as_user('d3');
select pg_temp.ok((select count(*) from public.calls) = 0, 'a stranger sees no calls');
select pg_temp.as_user('d4');
select pg_temp.ok((select count(*) from public.calls) = 0, 'an admin sees no one else''s calls');
select pg_temp.as_user('d1');
select pg_temp.ok(pg_temp.refused($$update public.calls set end_reason = 'declined' where id = '00000000-0000-0000-0000-0000000074e1'$$, 'permission denied'), 'a member cannot change a call row');
select pg_temp.ok(pg_temp.refused($$delete from public.calls where id = '00000000-0000-0000-0000-0000000074e1'$$, 'permission denied'), 'a member cannot delete a call row');
reset role;
set local role anon;
select pg_temp.ok(pg_temp.refused($$select count(*) from public.calls$$, 'permission denied'), 'a visitor cannot read call history');
reset role;
set local role service_role;
select pg_temp.ok(pg_temp.refused($$select count(*) from public.calls$$, 'permission denied'), 'the server key cannot read call history');
reset role;

-- 5. Nothing else was touched.
select pg_temp.ok((select count(*)::text from public.direct_messages) = current_setting('t.msgs_before')
              and (select count(*)::text from public.conversations) = current_setting('t.convs_before'), 'no chat or message was added or removed');

rollback;
