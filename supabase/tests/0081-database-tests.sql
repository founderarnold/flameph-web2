\set ON_ERROR_STOP 1
-- 0081 database tests: starting a one-to-one video call (Step 15 piece 2b). Each line prints "ok: <case>".
-- Run on a LOCAL copy built from migrations 0001-0081, never on the live database. One transaction, rolled back.
-- People (ids ...0081xN): v1 Starter (paid), v2 Free, v3 Free. Chats v1-v2 and v2-v3.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000081' || lpad(replace(x, 'v', ''), 4, '0'))::uuid, x || '81@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['v1','v2','v3']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-00000081%';

create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000081' || lpad(replace(u, 'v', ''), 4, '0'))::uuid $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when u = '' then '' else pg_temp.uid(u)::text end, true); $$;
create or replace function pg_temp.chat(a text, b text) returns uuid language sql security definer as $$
  select id from public.conversations where member_a = least(pg_temp.uid(a), pg_temp.uid(b)) and member_b = greatest(pg_temp.uid(a), pg_temp.uid(b)) $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.refused(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then
  if position(code in sqlerrm) = 0 then raise notice 'expected % but got: %', code, sqlerrm; end if;
  return position(code in sqlerrm) > 0; end $$;
create or replace function pg_temp.set_switch(n text, v text) returns void language sql security definer as $$
  update public.settings set value = jsonb_set(value, array[n], to_jsonb(v)) where key = 'chat_switches'; $$;
create or replace function pg_temp.end_all() returns void language sql security definer as $$
  update public.calls set status = 'ended', ended_at = now(), end_reason = 'completed'
   where status <> 'ended' and (caller_id::text like '00000000-0000-0000-0000-00000081%'); $$;
create or replace function pg_temp.start_as(who text, other text, kind text) returns uuid language plpgsql as $$
begin perform pg_temp.as_user(who);
  if kind = 'video' then return public.start_video_call(pg_temp.chat(who, other)); end if;
  return public.start_call(pg_temp.chat(who, other)); end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

update public.profiles set tier = 'starter' where id = pg_temp.uid('v1');

set local role authenticated;
do $$ declare p text[]; c uuid; begin
  foreach p slice 1 in array array[['v1','v2'],['v2','v3']] loop
    perform pg_temp.as_user(p[1]);
    c := public.start_conversation(pg_temp.uid(p[2]));
    insert into public.direct_messages (conversation_id, body) values (c, 'Hello po!');
    perform pg_temp.as_user(p[2]);
    insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(p[1], p[2]), 'Hi!');
  end loop;
end $$;
reset role;

-- A. Who may run it.
select pg_temp.ok(has_function_privilege('authenticated', 'public.start_video_call(uuid)', 'execute'), 'A1 signed-in members may ask');
select pg_temp.ok(not has_function_privilege('anon', 'public.start_video_call(uuid)', 'execute'), 'A2 visitors may not');
select pg_temp.ok(public.chat_switch_mode('video_calls') = 'off', 'A3 the Video calls switch is still Off');

-- B. Switch Off: nobody can start a video call.
set local role authenticated;
select pg_temp.ok(pg_temp.refused($$select pg_temp.start_as('v1', 'v2', 'video')$$, 'feature_paused'), 'B1 Off: even a paid member is refused');
reset role;

-- C. Switch on for paid members.
select pg_temp.set_switch('video_calls', 'paid');
select pg_temp.set_switch('voice_calls', 'everyone');
set local role authenticated;
do $$ declare cid uuid; k text; s text; begin
  cid := pg_temp.start_as('v1', 'v2', 'video');
  select kind, status into k, s from public.calls where calls.id = cid;
  perform pg_temp.ok(k = 'video' and s = 'ringing', 'C1 a paid member starts a video call: it rings, saved as video');
  perform pg_temp.as_user('v2');
  perform pg_temp.ok(public.answer_call(cid) = 'ok', 'C2 a Free member can answer it');
end $$;
select pg_temp.ok(pg_temp.refused($$select pg_temp.start_as('v1', 'v2', 'video')$$, 'call_you_are_on_a_call'), 'C3 one call at a time');
reset role;
select pg_temp.end_all();
set local role authenticated;
select pg_temp.ok(pg_temp.refused($$select pg_temp.start_as('v2', 'v1', 'video')$$, 'call_not_paid'), 'C4 a Free member cannot start a video call');
select pg_temp.ok(pg_temp.refused($$select pg_temp.start_as('v2', 'v3', 'video')$$, 'call_not_paid'), 'C5 not between two Free members either');
do $$ declare cid uuid; begin
  cid := pg_temp.start_as('v2', 'v1', 'voice');
  perform pg_temp.ok((select kind from public.calls where calls.id = cid) = 'voice', 'C6 voice calls stay free and stay voice');
end $$;
reset role;
select pg_temp.end_all();

-- D. Five starts a day, then no more (voice calls still work).
set local role authenticated;
do $$ declare i int; begin
  for i in 1..4 loop perform pg_temp.start_as('v1', 'v2', 'video'); perform pg_temp.end_all(); end loop;
end $$;
select pg_temp.ok(pg_temp.refused($$select pg_temp.start_as('v1', 'v2', 'video')$$, 'call_daily_limit'), 'D1 the 6th video call today is refused');
select pg_temp.ok(pg_temp.start_as('v1', 'v2', 'voice') is not null, 'D2 voice still works after the daily limit');
reset role;
select pg_temp.end_all();

-- E. The other person busy on another call: saved as a busy video call.
set local role authenticated;
do $$ declare cid uuid; b uuid; begin
  perform pg_temp.start_as('v3', 'v2', 'voice');
  update public.profiles set tier = 'starter' where profiles.id = pg_temp.uid('v1');
end $$;
reset role;
update public.settings set value = value where key = 'chat_switches';
-- v1 already used 5 starts today, so move those calls to yesterday for this case.
update public.calls set started_at = started_at - interval '1 day' where caller_id = pg_temp.uid('v1') and kind = 'video';
set local role authenticated;
do $$ declare cid uuid; begin
  cid := pg_temp.start_as('v1', 'v2', 'video');
  perform pg_temp.ok((select status || '/' || end_reason || '/' || kind from public.calls where calls.id = cid) = 'ended/busy/video', 'E1 other person busy: saved as a busy video call');
end $$;
reset role;

rollback;
