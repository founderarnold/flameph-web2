\set ON_ERROR_STOP 1
-- 0080 database tests: video and group calls for PAID members (Step 15). Each line prints "ok: <case>".
-- Run on a LOCAL copy built from migrations 0001-0080, never on the live database. One transaction, rolled back.
-- People (ids ...0080xN):
--   x1 Starter (paid)     x2 Free friend of x1, x3 and x5     x3 Pro (paid)     x4 Champion, suspended
--   x5 Micro whose paid time ended yesterday     x6 Neo + pilot     x7 Free + pilot     x8 Starter + pilot

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000080' || lpad(replace(x, 'x', ''), 4, '0'))::uuid, x || '80@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['x1','x2','x3','x4','x5','x6','x7','x8']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-00000080%';

create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000080' || lpad(replace(u, 'x', ''), 4, '0'))::uuid $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when u = '' then '' else pg_temp.uid(u)::text end, true); $$;
create or replace function pg_temp.chat(a text, b text) returns uuid language sql security definer as $$
  select id from public.conversations where member_a = least(pg_temp.uid(a), pg_temp.uid(b)) and member_b = greatest(pg_temp.uid(a), pg_temp.uid(b)) $$;
create or replace function pg_temp.expect(who text, conv uuid, kind text, want text, what text) returns void language plpgsql as $$
declare got text;
begin
  perform pg_temp.as_user(who);
  got := public.call_permission(conv, kind);
  if got is distinct from want then raise exception 'FAILED: % (wanted %, got %)', what, want, got; end if;
  raise notice 'ok: % -> %', what, got;
end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.refused(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then
  if position(code in sqlerrm) = 0 then raise notice 'expected % but got: %', code, sqlerrm; end if;
  return position(code in sqlerrm) > 0; end $$;
create or replace function pg_temp.set_switch(n text, v text) returns void language sql security definer as $$
  update public.settings set value = jsonb_set(value, array[n], to_jsonb(v)) where key = 'chat_switches'; $$;
-- Write a call as the database owner (no signed-in member, so the call history check doesn't run).
create or replace function pg_temp.past_call(caller text, callee text, mins int, ago interval, kind text default 'video') returns void
language sql security definer as $$
  select set_config('request.jwt.claim.sub', '', true);
  insert into public.calls (conversation_id, caller_id, callee_id, kind, status, started_at, answered_at, ended_at, end_reason)
  values (pg_temp.chat(caller, callee), pg_temp.uid(caller), pg_temp.uid(callee), kind, 'ended', now() - ago,
          now() - ago, now() - ago + make_interval(mins => mins), 'completed');
$$;
create or replace function pg_temp.allowance(who text) returns jsonb language plpgsql as $$
begin perform pg_temp.as_user(who); return public.my_call_allowance(); end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Tiers (as the admin side would set them).
update public.profiles set tier = 'starter' where id = pg_temp.uid('x1');
update public.profiles set tier = 'pro' where id = pg_temp.uid('x3');
update public.profiles set tier = 'champion', status = 'suspended' where id = pg_temp.uid('x4');
update public.profiles set tier = 'micro', paid_until = now() - interval '1 day' where id = pg_temp.uid('x5');
update public.profiles set tier = 'neo', paid_until = now() + interval '30 days' where id = pg_temp.uid('x6');
update public.profiles set tier = 'starter' where id = pg_temp.uid('x8');
insert into public.chat_pilot_members (user_id, site, place) select pg_temp.uid(x), 'flameph', 'Test' from unnest(array['x6','x7','x8']) x;

-- Chats, made the normal way (accepted by both).
set local role authenticated;
do $$ declare p text[]; c uuid; begin
  foreach p slice 1 in array array[['x1','x2'],['x3','x2'],['x5','x2'],['x6','x7'],['x7','x8'],['x1','x3']] loop
    perform pg_temp.as_user(p[1]);
    c := public.start_conversation(pg_temp.uid(p[2]));
    insert into public.direct_messages (conversation_id, body) values (c, 'Hello po!');
    perform pg_temp.as_user(p[2]);
    insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(p[1], p[2]), 'Hi!');
  end loop;
end $$;
reset role;

-- A. The rules row and the switches as the database update leaves them.
select pg_temp.ok((select value ->> 'max_people' from public.settings where key = 'paid_call_rules') = '5', 'A1 rules: up to 5 people');
select pg_temp.ok((select value -> 'call_minutes' from public.settings where key = 'paid_call_rules')
  = '{"starter":30,"micro":30,"neo":30,"pro":60,"champion":60}'::jsonb, 'A2 rules: 30 min calls, 60 for Pro and Champion');
select pg_temp.ok((select value -> 'monthly_minutes' from public.settings where key = 'paid_call_rules')
  = '{"starter":120,"micro":240,"neo":360,"pro":480,"champion":600}'::jsonb, 'A3 rules: monthly minutes as in the table');
select pg_temp.ok((select is_public from public.settings where key = 'paid_call_rules'), 'A4 rules row is public (numbers only)');
select pg_temp.ok(public.chat_switch_mode('video_calls') = 'off' and public.chat_switch_mode('group_calls') = 'off', 'A5 video and group switches are still Off');
set local role anon;
select pg_temp.ok((select count(*) from public.settings where key = 'paid_call_rules') = 1, 'A6 visitors can read the rules');
reset role;

-- B. Who counts as paid.
select pg_temp.ok(public.member_paid_tier(pg_temp.uid('x1')) = 'starter', 'B1 Starter counts as paid');
select pg_temp.ok(public.member_paid_tier(pg_temp.uid('x2')) is null, 'B2 Free does not');
select pg_temp.ok(public.member_paid_tier(pg_temp.uid('x4')) is null, 'B3 a suspended Champion does not');
select pg_temp.ok(public.member_paid_tier(pg_temp.uid('x5')) is null, 'B4 paid time ended yesterday: back to Free automatically');
select pg_temp.ok(public.member_paid_tier(pg_temp.uid('x6')) = 'neo', 'B5 paid until next month: paid');

-- C. A member cannot make themselves paid.
set local role authenticated;
select pg_temp.as_user('x2');
update public.profiles set tier = 'champion', paid_until = now() + interval '1 year' where id = auth.uid();
select pg_temp.as_user('x5');
update public.profiles set paid_until = now() + interval '1 year' where id = auth.uid();
reset role;
select pg_temp.ok((select tier from public.profiles where id = pg_temp.uid('x2')) = 'free'
  and (select paid_until from public.profiles where id = pg_temp.uid('x2')) is null, 'C1 a Free member cannot give themselves a paid tier');
select pg_temp.ok((select paid_until from public.profiles where id = pg_temp.uid('x5')) < now(), 'C2 nor push their own end date');

-- D. Switch Off: nobody gets video, paid or not.
set local role authenticated;
select pg_temp.expect('x1', pg_temp.chat('x1','x2'), 'video', 'calls_off', 'D1 video Off: even a paid member gets nothing');
reset role;

-- E. Paid members: on by itself for paid members only.
select pg_temp.set_switch('video_calls', 'paid'); select pg_temp.set_switch('group_calls', 'paid');
select pg_temp.set_switch('voice_calls', 'everyone');
set local role authenticated;
select pg_temp.expect('x1', pg_temp.chat('x1','x2'), 'video', 'ok', 'E1 a Starter may video call a Free friend');
select pg_temp.expect('x2', pg_temp.chat('x1','x2'), 'video', 'not_paid', 'E2 the Free friend may not start one');
select pg_temp.expect('x5', pg_temp.chat('x5','x2'), 'video', 'not_paid', 'E3 paid time ended: not_paid');
select pg_temp.expect('x2', pg_temp.chat('x1','x2'), 'voice', 'ok', 'E4 voice calls are unchanged for Free members');
select pg_temp.ok((pg_temp.allowance('x1') ->> 'video_on')::boolean and (pg_temp.allowance('x1') ->> 'group_on')::boolean, 'E5 buttons on by themselves for the paid member');
select pg_temp.ok(not (pg_temp.allowance('x2') ->> 'video_on')::boolean, 'E6 and off for the Free member');
select pg_temp.as_user('x1');
select pg_temp.ok((public.my_chat_switches() ->> 'video_calls')::boolean, 'E7 my_chat_switches agrees (paid)');
select pg_temp.as_user('x2');
select pg_temp.ok(not (public.my_chat_switches() ->> 'video_calls')::boolean, 'E8 my_chat_switches agrees (Free)');
reset role;
select pg_temp.set_switch('video_calls', 'everyone');
select pg_temp.ok(public.chat_switch_mode('video_calls') = 'paid', 'E9 "Everyone" is never possible: it reads as Paid members');
select pg_temp.set_switch('video_calls', 'paid');

-- F. Pilot: pilot list AND paid.
select pg_temp.set_switch('video_calls', 'pilot');
set local role authenticated;
select pg_temp.expect('x6', pg_temp.chat('x6','x7'), 'video', 'ok', 'F1 pilot + paid may call a pilot friend on Free');
select pg_temp.expect('x7', pg_temp.chat('x7','x8'), 'video', 'not_paid', 'F2 pilot but Free: not_paid');
select pg_temp.expect('x1', pg_temp.chat('x1','x2'), 'video', 'not_in_pilot', 'F3 paid but not in the pilot: not_in_pilot');
reset role;
select pg_temp.set_switch('video_calls', 'paid');

-- G. The allowance shown on screen.
set local role authenticated;
select pg_temp.ok(pg_temp.allowance('x1') @> '{"paid":true,"tier":"starter","call_minutes":30,"monthly_minutes":120,"used_minutes":0,"left_minutes":120,"max_people":5,"daily_starts":5,"camera_starts_off":true}', 'G1 Starter: 30 min calls, 120 a month');
select pg_temp.ok(pg_temp.allowance('x3') @> '{"tier":"pro","call_minutes":60,"monthly_minutes":480}', 'G2 Pro: 60 min calls, 480 a month');
select pg_temp.ok(pg_temp.allowance('x2') @> '{"paid":false,"call_minutes":0,"monthly_minutes":0}', 'G3 Free: no video minutes');
select pg_temp.ok(pg_temp.allowance('x6') ->> 'paid_until' is not null, 'G4 the end date is shown to the member');
select pg_temp.as_user('');
select pg_temp.ok(public.my_call_allowance() is null, 'G5 nothing when not signed in');
reset role;

-- H. Monthly minutes (counted by call length, not times the people).
select pg_temp.past_call('x1', 'x2', 30, interval '3 hours');
select pg_temp.past_call('x1', 'x2', 30, interval '2 hours');
select pg_temp.past_call('x1', 'x2', 30, interval '90 minutes');
select pg_temp.past_call('x1', 'x2', 29, interval '50 minutes');
select pg_temp.past_call('x1', 'x2', 45, interval '40 minutes', 'voice');
set local role authenticated;
select pg_temp.ok((pg_temp.allowance('x1') ->> 'used_minutes')::int = 119, 'H1 119 video minutes used; voice minutes not counted');
select pg_temp.expect('x1', pg_temp.chat('x1','x2'), 'video', 'ok', 'H2 1 minute left: may still start');
reset role;
select pg_temp.past_call('x1', 'x2', 1, interval '5 minutes');
set local role authenticated;
select pg_temp.expect('x1', pg_temp.chat('x1','x2'), 'video', 'minutes_used_up', 'H3 120 of 120 used: minutes_used_up');
select pg_temp.ok((pg_temp.allowance('x1') ->> 'left_minutes')::int = 0, 'H4 0 minutes left shown');
select pg_temp.expect('x1', pg_temp.chat('x1','x2'), 'voice', 'ok', 'H5 voice calls still work after the video minutes run out');
reset role;

-- I. At most 5 video calls started a day.
select pg_temp.past_call('x3', 'x2', 1, make_interval(mins => n)) from generate_series(1, 4) n;
set local role authenticated;
select pg_temp.expect('x3', pg_temp.chat('x3','x2'), 'video', 'ok', 'I1 4 started today: may start a 5th');
reset role;
select pg_temp.past_call('x3', 'x2', 1, interval '6 minutes');
set local role authenticated;
select pg_temp.expect('x3', pg_temp.chat('x3','x2'), 'video', 'daily_limit', 'I2 5 started today: daily_limit');
reset role;

-- J. Answering: the person called may be on Free; the starter must still be paid.
select set_config('request.jwt.claim.sub', '', true);
insert into public.calls (conversation_id, caller_id, callee_id, kind, status) values (pg_temp.chat('x6','x7'), pg_temp.uid('x6'), pg_temp.uid('x7'), 'video', 'ringing');
set local role authenticated;
select pg_temp.as_user('x7');
select pg_temp.ok(public.answer_call((select id from public.calls where caller_id = pg_temp.uid('x6') and status = 'ringing')) = 'ok', 'J1 a Free member answers a paid member''s video call');
reset role;
update public.calls set status = 'ended', ended_at = now(), end_reason = 'completed' where caller_id = pg_temp.uid('x6') and status = 'connected';
select set_config('request.jwt.claim.sub', '', true);
insert into public.calls (conversation_id, caller_id, callee_id, kind, status) values (pg_temp.chat('x6','x7'), pg_temp.uid('x6'), pg_temp.uid('x7'), 'video', 'ringing');
update public.profiles set paid_until = now() - interval '1 minute' where id = pg_temp.uid('x6');
set local role authenticated;
select pg_temp.as_user('x7');
select pg_temp.ok(public.answer_call((select id from public.calls where caller_id = pg_temp.uid('x6') and status = 'ringing')) = 'not_paid', 'J2 starter''s paid time ended while ringing: not connected');
reset role;
select pg_temp.ok(not exists (select 1 from public.calls where caller_id = pg_temp.uid('x6') and status <> 'ended')
  and exists (select 1 from public.calls where caller_id = pg_temp.uid('x6') and end_reason = 'failed'), 'J3 that call is closed');

-- K. The time limit.
select set_config('request.jwt.claim.sub', '', true);
insert into public.calls (conversation_id, caller_id, callee_id, kind, status, started_at, answered_at)
values (pg_temp.chat('x1','x3'), pg_temp.uid('x1'), pg_temp.uid('x3'), 'video', 'connected', now() - interval '32 minutes', now() - interval '31 minutes');
select public.close_stale_calls(array[pg_temp.uid('x1')]);
select pg_temp.ok((select end_reason || ' ' || duration_seconds from public.calls where caller_id = pg_temp.uid('x1') and conversation_id = pg_temp.chat('x1','x3')) = 'time_limit 1800',
  'K1 Starter''s video call past 30 min: ended as time_limit at exactly 30 min');
insert into public.calls (conversation_id, caller_id, callee_id, kind, status, started_at, answered_at)
values (pg_temp.chat('x1','x3'), pg_temp.uid('x3'), pg_temp.uid('x1'), 'video', 'connected', now() - interval '46 minutes', now() - interval '45 minutes');
select public.close_stale_calls(array[pg_temp.uid('x3')]);
select pg_temp.ok((select status from public.calls where caller_id = pg_temp.uid('x3') and conversation_id = pg_temp.chat('x1','x3')) = 'connected', 'K2 Pro''s video call at 45 min keeps going (60 min limit)');
update public.calls set answered_at = now() - interval '61 minutes', started_at = now() - interval '62 minutes' where caller_id = pg_temp.uid('x3') and status = 'connected';
select public.close_stale_calls(array[pg_temp.uid('x3')]);
select pg_temp.ok((select end_reason || ' ' || duration_seconds from public.calls where caller_id = pg_temp.uid('x3') and conversation_id = pg_temp.chat('x1','x3')) = 'time_limit 3600', 'K3 Pro''s call past 60 min: ended at 60 min');
insert into public.calls (conversation_id, caller_id, callee_id, kind, status, started_at, answered_at)
values (pg_temp.chat('x1','x2'), pg_temp.uid('x2'), pg_temp.uid('x1'), 'voice', 'connected', now() - interval '41 minutes', now() - interval '40 minutes');
select public.close_stale_calls(array[pg_temp.uid('x2')]);
select pg_temp.ok((select status from public.calls where caller_id = pg_temp.uid('x2') and kind = 'voice' and answered_at > now() - interval '41 minutes') = 'connected', 'K4 voice calls have no time limit');

-- L. Rights.
set local role anon;
select pg_temp.ok(pg_temp.refused('select public.my_call_allowance()', 'permission denied'), 'L1 visitors cannot read an allowance');
set local role authenticated;
select pg_temp.ok(pg_temp.refused($$select public.member_paid_tier(gen_random_uuid())$$, 'permission denied'), 'L2 members cannot look up others'' tiers this way');
select pg_temp.ok(pg_temp.refused($$select public.call_permission_as(gen_random_uuid(), 'video', gen_random_uuid(), false)$$, 'permission denied'), 'L3 members cannot skip the starting checks');
select pg_temp.ok(pg_temp.refused($$select public.paid_minutes_used(gen_random_uuid())$$, 'permission denied'), 'L4 members cannot read others'' minutes');
reset role;

rollback;
