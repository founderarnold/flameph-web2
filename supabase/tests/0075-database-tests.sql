\set ON_ERROR_STOP 1
-- 0075 database tests: who may call whom. Every "should be allowed" and "should be blocked" case for a one-to-one call,
-- through call_permission() and through the call history check. Each line prints "ok: <case> -> <answer>".
-- Run on a LOCAL copy built from migrations 0001-0075, never on the live database. One transaction, rolled back.
-- People (ids ...0075eN):
--   e1 caller            e2 friend (chat accepted by both)     e3 stranger (no chat with e1)
--   e4 wrote to e1 (e1 hasn't accepted: still a message request)
--   e5 friend whom e1 later blocks     e6 friend who gets suspended     e7 friend who gets muted by a moderator
--   e8 + e9 pilot members who chat      e10 friend who closed their account

begin;

-- True once 0080 (paid video and group call rules) is in this copy; a few lock checks read differently after it.
create or replace function pg_temp.has0080() returns boolean language sql security definer as $$ select exists (select 1 from public.settings where key = 'paid_call_rules') $$;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000075' || lpad(x, 4, '0'))::uuid, 'e' || x || '75@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['e1','e2','e3','e4','e5','e6','e7','e8','e9','e10']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 3), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-00000075%';

create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000075' || lpad(u, 4, '0'))::uuid $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when u = '' then '' else pg_temp.uid(u)::text end, true); $$;
-- The chat id of a pair, looked up as the database owner (members may not see a chat after a block, but the id is still that chat's).
create or replace function pg_temp.chat(a text, b text) returns uuid language sql security definer as $$
  select id from public.conversations where member_a = least(pg_temp.uid(a), pg_temp.uid(b)) and member_b = greatest(pg_temp.uid(a), pg_temp.uid(b)) $$;
-- expect(who, chat, kind, answer, case): as member `who`, call_permission must give `answer`.
create or replace function pg_temp.expect(who text, conv uuid, kind text, want text, what text) returns void language plpgsql as $$
declare got text;
begin
  perform pg_temp.as_user(who);
  got := public.call_permission(conv, kind);
  if got is distinct from want then raise exception 'FAILED: % (wanted %, got %)', what, want, got; end if;
  if public.can_call(conv, kind) <> (want = 'ok') then raise exception 'FAILED: can_call disagrees for %', what; end if;
  raise notice 'ok: % -> %', what, got;
end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.refused(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then
  if position(code in sqlerrm) = 0 then raise notice 'expected % but got: %', code, sqlerrm; end if;
  return position(code in sqlerrm) > 0; end $$;
create or replace function pg_temp.works(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return true; exception when others then raise notice 'unexpected: %', sqlerrm; return false; end $$;
create or replace function pg_temp.set_switch(n text, v text) returns void language sql as $$
  update public.settings set value = jsonb_set(value, array[n], to_jsonb(v)) where key = 'chat_switches'; $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Chats, made the normal way (start_conversation + a message from each side = accepted by both).
set local role authenticated;
do $$ declare p text[]; c uuid; begin
  foreach p slice 1 in array array[['e1','e2'],['e1','e5'],['e1','e6'],['e1','e7'],['e1','e10'],['e8','e9'],['e8','e1']] loop
    perform pg_temp.as_user(p[1]);
    c := public.start_conversation(pg_temp.uid(p[2]));   -- its own step, so the new chat is visible to the message check
    insert into public.direct_messages (conversation_id, body) values (c, 'Hello po!');
    perform pg_temp.as_user(p[2]);
    insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(p[1], p[2]), 'Hi! Kumusta?');
  end loop;
end $$;
-- e4 writes to e1; e1 never answers or accepts (a message request).
select pg_temp.as_user('e4');
select set_config('t.c41', public.start_conversation(pg_temp.uid('e1'))::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.c41')::uuid, 'Good day, may I ask about your products?');
reset role;
select set_config('t.msgs_before', (select count(*)::text from public.direct_messages), true);
select set_config('t.calls_before', (select count(*)::text from public.calls), true);

set local role authenticated;
-- A. Calls switched off (the starting point).
select pg_temp.expect('e1', pg_temp.chat('e1','e2'), 'voice', 'calls_off', 'A1 voice calls Off: even friends cannot call');
reset role; select pg_temp.set_switch('voice_calls', 'everyone'); set local role authenticated;

-- B. Allowed.
select pg_temp.expect('e1', pg_temp.chat('e1','e2'), 'voice', 'ok', 'B1 friends with an accepted chat: caller may call');
select pg_temp.expect('e2', pg_temp.chat('e1','e2'), 'voice', 'ok', 'B2 friends with an accepted chat: the other way too');

-- C. Not in that chat.
select pg_temp.expect('e3', pg_temp.chat('e1','e2'), 'voice', 'not_in_chat', 'C1 a stranger using someone else''s chat');
select pg_temp.expect('e1', gen_random_uuid(), 'voice', 'not_in_chat', 'C2 a chat that does not exist (or a group chat)');
select pg_temp.expect('e1', null, 'voice', 'not_in_chat', 'C3 no chat given');

-- D. Message request not accepted yet.
select pg_temp.expect('e1', pg_temp.chat('e1','e4'), 'voice', 'not_accepted', 'D1 request not accepted: the person who got it cannot call yet');
select pg_temp.expect('e4', pg_temp.chat('e1','e4'), 'voice', 'not_accepted', 'D2 request not accepted: the sender cannot call either');

-- E. Blocking.
reset role; insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('e1'), pg_temp.uid('e5')); set local role authenticated;
select pg_temp.expect('e1', pg_temp.chat('e1','e5'), 'voice', 'blocked', 'E1 caller blocked the other person');
select pg_temp.expect('e5', pg_temp.chat('e1','e5'), 'voice', 'blocked', 'E2 caller was blocked by the other person');
reset role; delete from public.member_blocks where blocker_id = pg_temp.uid('e1') and blocked_id = pg_temp.uid('e5'); set local role authenticated;
select pg_temp.expect('e5', pg_temp.chat('e1','e5'), 'voice', 'ok', 'E3 after unblocking, calls work again');

-- F. Suspended and closed accounts.
reset role;
update public.profiles set status = 'suspended' where id = pg_temp.uid('e6');
update public.profiles set status = 'closed' where id = pg_temp.uid('e10');
set local role authenticated;
select pg_temp.expect('e6', pg_temp.chat('e1','e6'), 'voice', 'not_active_member', 'F1 a suspended member cannot call');
select pg_temp.expect('e1', pg_temp.chat('e1','e6'), 'voice', 'unavailable', 'F2 nobody can call a suspended member (reason not revealed)');
select pg_temp.expect('e10', pg_temp.chat('e1','e10'), 'voice', 'not_active_member', 'F3 a closed account cannot call');
select pg_temp.expect('e1', pg_temp.chat('e1','e10'), 'voice', 'unavailable', 'F4 nobody can call a closed account');

-- G. Muted or banned by a moderator.
reset role;
insert into public.member_restrictions (user_id, kind, until) values (pg_temp.uid('e7'), 'mute', now() + interval '7 days');
set local role authenticated;
select pg_temp.expect('e7', pg_temp.chat('e1','e7'), 'voice', 'moderator_mute', 'G1 a muted member cannot call');
select pg_temp.expect('e1', pg_temp.chat('e1','e7'), 'voice', 'unavailable', 'G2 nobody can call a muted member (reason not revealed)');
reset role; update public.member_restrictions set until = now() - interval '1 minute' where user_id = pg_temp.uid('e7'); set local role authenticated;
select pg_temp.expect('e7', pg_temp.chat('e1','e7'), 'voice', 'ok', 'G3 when the mute has ended, calls work again');
reset role; update public.member_restrictions set until = null, kind = 'ban' where user_id = pg_temp.uid('e7'); set local role authenticated;
select pg_temp.expect('e7', pg_temp.chat('e1','e7'), 'voice', 'moderator_mute', 'G4 a banned member cannot call');

-- H. Pilot only.
reset role;
select pg_temp.set_switch('voice_calls', 'pilot');
insert into public.chat_pilot_members (user_id, site, place) values (pg_temp.uid('e8'), 'flameph', 'FLAME Batangas chapter'), (pg_temp.uid('e9'), 'flameph', 'FLAME Batangas chapter');
set local role authenticated;
select pg_temp.expect('e8', pg_temp.chat('e8','e9'), 'voice', 'ok', 'H1 Pilot only: two pilot members may call');
select pg_temp.expect('e1', pg_temp.chat('e1','e2'), 'voice', 'not_in_pilot', 'H2 Pilot only: two people outside the pilot cannot');
select pg_temp.expect('e8', pg_temp.chat('e8','e1'), 'voice', 'not_in_pilot', 'H3 Pilot only: a pilot member cannot call someone outside it');
select pg_temp.expect('e1', pg_temp.chat('e8','e1'), 'voice', 'not_in_pilot', 'H4 Pilot only: someone outside cannot call a pilot member');
reset role; update public.chat_pilot_members set removed_at = now() where user_id = pg_temp.uid('e9'); set local role authenticated;
select pg_temp.expect('e8', pg_temp.chat('e8','e9'), 'voice', 'not_in_pilot', 'H5 Pilot only: someone taken out of the pilot cannot be called');
reset role; select pg_temp.set_switch('voice_calls', 'everyone'); set local role authenticated;

-- I. Video stays locked.
reset role; select pg_temp.set_switch('video_calls', 'everyone'); set local role authenticated;
-- From 0080 a saved "everyone" means "paid members", and e1 is on Free, so the answer is not_paid (0080 tests the rest).
select pg_temp.expect('e1', pg_temp.chat('e1','e2'), 'video',
  case when pg_temp.has0080() then 'not_paid' else 'calls_off' end,
  'I1 video calls stay off, even for friends, even if the row says Everyone (from 0080: Free members get not_paid)');
select pg_temp.expect('e1', pg_temp.chat('e1','e2'), 'group', 'calls_off', 'I2 any other call type is refused');

-- J. Not signed in.
select pg_temp.expect('', pg_temp.chat('e1','e2'), 'voice', 'not_signed_in', 'J1 not signed in');
reset role;
set local role anon;
select pg_temp.ok(pg_temp.refused($$select public.call_permission(gen_random_uuid(), 'voice')$$, 'permission denied'), 'J2 a visitor cannot even ask');
reset role;

-- K. The call history check uses the same rules (database owner writing for a signed-in member, as Step 5 will).
select pg_temp.as_user('e1');
select pg_temp.ok(pg_temp.works($$insert into public.calls (conversation_id, caller_id, callee_id) values (pg_temp.chat('e1','e2'), pg_temp.uid('e1'), pg_temp.uid('e2'))$$), 'K1 allowed call is saved');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values (pg_temp.chat('e1','e2'), pg_temp.uid('e2'), pg_temp.uid('e1'))$$, 'call_not_yours'), 'K2 nobody can start a call in someone else''s name');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values (pg_temp.chat('e1','e4'), pg_temp.uid('e1'), pg_temp.uid('e4'))$$, 'call_not_accepted'), 'K3 request not accepted: refused');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values (pg_temp.chat('e1','e6'), pg_temp.uid('e1'), pg_temp.uid('e6'))$$, 'call_unavailable'), 'K4 suspended member: refused');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id, kind) values (pg_temp.chat('e1','e2'), pg_temp.uid('e1'), pg_temp.uid('e2'), 'video')$$, case when pg_temp.has0080() then 'call_not_paid' else 'feature_paused' end), 'K5 video: refused (from 0080: refused for a Free member)');
select pg_temp.set_switch('voice_calls', 'off');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values (pg_temp.chat('e1','e2'), pg_temp.uid('e1'), pg_temp.uid('e2'))$$, 'feature_paused'), 'K6 calls switched off: refused');
insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('e2'), pg_temp.uid('e1'));
select pg_temp.set_switch('voice_calls', 'everyone');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values (pg_temp.chat('e1','e2'), pg_temp.uid('e1'), pg_temp.uid('e2'))$$, 'call_blocked'), 'K7 blocked: refused');
select pg_temp.as_user('');

-- L. Nothing else changed.
select pg_temp.ok((select count(*)::text from public.direct_messages) = current_setting('t.msgs_before'), 'L1 no message was added or removed by these checks');
select pg_temp.ok((select count(*) from public.calls) = current_setting('t.calls_before')::int + 1, 'L2 only the one allowed call was saved');

rollback;
