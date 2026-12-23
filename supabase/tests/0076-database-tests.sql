\set ON_ERROR_STOP 1
-- 0076 database tests: the steps of a one-to-one voice call (start, handshake notes, answer, hang up).
-- Run on a LOCAL copy built from migrations 0001-0076, never on the live database. One transaction, rolled back.
-- Each line prints "ok: <case>".
-- People (ids ...0076eN): e1 caller, e2 friend of e1, e3 stranger, e4 wrote to e1 (request not accepted),
--   e5 friend of e1 and of e2, e6 friend of e1 who blocks e1 during a call, e8 + e9 friends (call limit).

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000076' || lpad(x, 4, '0'))::uuid, 'e' || x || '76@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['e1','e2','e3','e4','e5','e6','e8','e9']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 3), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-00000076%';

create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000076' || lpad(u, 4, '0'))::uuid $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when u = '' then '' else pg_temp.uid(u)::text end, true); $$;
create or replace function pg_temp.chat(a text, b text) returns uuid language sql security definer as $$
  select id from public.conversations where member_a = least(pg_temp.uid(a), pg_temp.uid(b)) and member_b = greatest(pg_temp.uid(a), pg_temp.uid(b)) $$;
create or replace function pg_temp.call_row(i uuid) returns public.calls language sql security definer as $$ select * from public.calls where id = i $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.refused(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then
  if position(code in sqlerrm) = 0 then raise notice 'expected % but got: %', code, sqlerrm; end if;
  return position(code in sqlerrm) > 0; end $$;
create or replace function pg_temp.works(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return true; exception when others then raise notice 'unexpected: %', sqlerrm; return false; end $$;
create or replace function pg_temp.set_switch(n text, v text) returns void language sql security definer as $$
  update public.settings set value = jsonb_set(value, array[n], to_jsonb(v)) where key = 'chat_switches'; $$;
-- start(who, other): as `who`, start a call in their chat with `other`; the id is kept in t.<name>.
create or replace function pg_temp.start(who text, other text, name text) returns uuid language plpgsql as $$
declare i uuid; begin
  perform pg_temp.as_user(who);
  i := public.start_call(pg_temp.chat(who, other));
  perform set_config('t.' || name, i::text, true);
  return i;
end $$;
create or replace function pg_temp.c(name text) returns uuid language sql as $$ select current_setting('t.' || name)::uuid $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Chats, made the normal way (start_conversation + a message from each side = accepted by both).
set local role authenticated;
do $$ declare p text[]; c uuid; begin
  foreach p slice 1 in array array[['e1','e2'],['e1','e5'],['e5','e2'],['e1','e6'],['e8','e9']] loop
    perform pg_temp.as_user(p[1]);
    c := public.start_conversation(pg_temp.uid(p[2]));
    insert into public.direct_messages (conversation_id, body) values (c, 'Hello po!');
    perform pg_temp.as_user(p[2]);
    insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(p[1], p[2]), 'Hi! Kumusta?');
  end loop;
end $$;
select pg_temp.as_user('e4');
select set_config('t.c41', public.start_conversation(pg_temp.uid('e1'))::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.c41')::uuid, 'Good day po');
reset role;
select set_config('t.msgs_before', (select count(*)::text from public.direct_messages), true);
set local role authenticated;

-- A. Switched off.
select pg_temp.as_user('e1');
select pg_temp.ok(pg_temp.refused($$select public.start_call(pg_temp.chat('e1','e2'))$$, 'feature_paused'), 'A1 calls switched Off: Call is refused');
select pg_temp.ok((select count(*) from public.calls) = 0, 'A2 nothing was saved');
select pg_temp.set_switch('voice_calls', 'everyone');

-- B. A call that rings, is answered, and is hung up.
select pg_temp.start('e1', 'e2', 'k1');
select pg_temp.ok((select status = 'ringing' and route = 'direct' and kind = 'voice' and answered_at is null from pg_temp.call_row(pg_temp.c('k1'))), 'B1 start_call saves a ringing voice call, direct route');
select pg_temp.ok((select count(*) from public.calls where id = pg_temp.c('k1')) = 1, 'B2 the caller can see the call');
select pg_temp.as_user('e2');
select pg_temp.ok((select count(*) from public.calls where id = pg_temp.c('k1')) = 1, 'B3 the other person can see the call');
select pg_temp.as_user('e3');
select pg_temp.ok((select count(*) from public.calls where id = pg_temp.c('k1')) = 0, 'B4 a stranger cannot see the call');
select pg_temp.ok(pg_temp.refused($$select public.send_call_signal(pg_temp.c('k1'), 'ice', '{"c":"x"}')$$, 'call_not_yours'), 'B5 a stranger cannot send a handshake note');
select pg_temp.ok(pg_temp.refused($$select public.answer_call(pg_temp.c('k1'))$$, 'call_not_yours'), 'B6 a stranger cannot answer');
select pg_temp.ok(pg_temp.refused($$select public.end_call(pg_temp.c('k1'))$$, 'call_not_yours'), 'B7 a stranger cannot hang up someone else''s call');

select pg_temp.as_user('e1');
select pg_temp.ok(pg_temp.works($$select public.send_call_signal(pg_temp.c('k1'), 'offer', '{"type":"offer","sdp":"v=0"}')$$), 'B8 the caller sends the offer');
select pg_temp.ok(pg_temp.refused($$select public.send_call_signal(pg_temp.c('k1'), 'answer', '{"type":"answer"}')$$, 'call_bad_signal'), 'B9 the caller cannot send an answer');
select pg_temp.ok(pg_temp.refused($$select public.send_call_signal(pg_temp.c('k1'), 'ringing', null)$$, 'call_bad_signal'), 'B10 the caller cannot say "ringing"');
select pg_temp.ok(pg_temp.refused($$select public.answer_call(pg_temp.c('k1'))$$, 'call_not_yours'), 'B11 the caller cannot answer their own call');
select pg_temp.ok(pg_temp.refused($$select public.send_call_signal(pg_temp.c('k1'), 'ice', '"text"')$$, 'call_bad_signal'), 'B12 a note must be an object');
select pg_temp.ok(pg_temp.refused($$select public.send_call_signal(pg_temp.c('k1'), 'ice', jsonb_build_object('c', repeat('x', 13000)))$$, 'call_bad_signal'), 'B13 an oversized note is refused');
select pg_temp.ok(pg_temp.refused($$select public.send_call_signal(pg_temp.c('k1'), 'voice', '{}')$$, 'call_bad_signal'), 'B14 an unknown kind of note is refused');
select pg_temp.ok(pg_temp.refused($$select public.start_call(pg_temp.chat('e1','e5'))$$, 'call_you_are_on_a_call'), 'B15 the caller cannot start a second call at the same time');

select pg_temp.as_user('e2');
select pg_temp.ok(pg_temp.works($$select public.send_call_signal(pg_temp.c('k1'), 'ringing', null)$$), 'B16 the other person''s phone says "ringing"');
select pg_temp.ok((select count(*) from public.call_signals where call_id = pg_temp.c('k1') and kind = 'offer') = 1, 'B17 the other person can read the offer');
select pg_temp.ok(pg_temp.refused($$select public.send_call_signal(pg_temp.c('k1'), 'offer', '{}')$$, 'call_bad_signal'), 'B18 the other person cannot send an offer');
select pg_temp.ok(pg_temp.refused($$select public.send_call_signal(pg_temp.c('k1'), 'answer', '{"type":"answer"}')$$, 'call_bad_signal'), 'B19 no answer note before tapping Answer');
select pg_temp.as_user('e3');
select pg_temp.ok((select count(*) from public.call_signals where call_id = pg_temp.c('k1')) = 0, 'B20 a stranger cannot read the handshake notes');

-- Busy: someone else calls a person who is already in a call.
select pg_temp.start('e5', 'e2', 'busy');
select pg_temp.ok((select status = 'ended' and end_reason = 'busy' from pg_temp.call_row(pg_temp.c('busy'))), 'B21 calling someone who is on a call: saved as "busy", no ringing');
select pg_temp.ok((select status = 'ringing' from pg_temp.call_row(pg_temp.c('k1'))), 'B22 the first call keeps ringing');

select pg_temp.as_user('e2');
select pg_temp.ok((select public.answer_call(pg_temp.c('k1'))) = 'ok', 'B23 the other person answers');
select pg_temp.ok((select status = 'connected' and answered_at is not null from pg_temp.call_row(pg_temp.c('k1'))), 'B24 the call is connected, with the time it was answered');
select pg_temp.ok(pg_temp.works($$select public.send_call_signal(pg_temp.c('k1'), 'answer', '{"type":"answer","sdp":"v=0"}')$$), 'B25 the answer note is sent after Answer');
select pg_temp.ok(pg_temp.works($$select public.send_call_signal(pg_temp.c('k1'), 'ice', '{"candidate":"x"}')$$), 'B26 both may send network routes');
select pg_temp.ok((select public.answer_call(pg_temp.c('k1'))) = 'ended', 'B27 answering twice does nothing');
select pg_temp.as_user('e1');
select pg_temp.ok(pg_temp.works($$select public.end_call(pg_temp.c('k1'))$$), 'B28 the caller hangs up');
select pg_temp.ok((select status = 'ended' and end_reason = 'completed' and duration_seconds >= 0 from pg_temp.call_row(pg_temp.c('k1'))), 'B29 saved as completed, with its length');
select pg_temp.ok((select count(*) from public.call_signals where call_id = pg_temp.c('k1') and payload is not null) = 0, 'B30 the handshake notes are emptied when the call ends');
select pg_temp.ok(pg_temp.refused($$select public.send_call_signal(pg_temp.c('k1'), 'ice', '{}')$$, 'call_ended'), 'B31 no notes after the call has ended');
select pg_temp.as_user('e2');
select pg_temp.ok(pg_temp.works($$select public.end_call(pg_temp.c('k1'), 'failed')$$), 'B32 hanging up again is harmless');
select pg_temp.ok((select end_reason = 'completed' from pg_temp.call_row(pg_temp.c('k1'))), 'B33 and does not change how it ended');

-- C. How unanswered calls end.
select pg_temp.start('e1', 'e2', 'k2');
select pg_temp.as_user('e2'); select public.end_call(pg_temp.c('k2'));
select pg_temp.ok((select end_reason = 'declined' and answered_at is null from pg_temp.call_row(pg_temp.c('k2'))), 'C1 the other person declines: declined');
select pg_temp.start('e1', 'e2', 'k3');
select public.end_call(pg_temp.c('k3'));
select pg_temp.ok((select end_reason = 'cancelled' from pg_temp.call_row(pg_temp.c('k3'))), 'C2 the caller hangs up before an answer: cancelled');
select pg_temp.start('e1', 'e2', 'k4');
select public.end_call(pg_temp.c('k4'), 'missed');
select pg_temp.ok((select end_reason = 'missed' from pg_temp.call_row(pg_temp.c('k4'))), 'C3 nobody answered in time: missed');
select pg_temp.start('e1', 'e2', 'k5');
select public.end_call(pg_temp.c('k5'), 'failed');
select pg_temp.ok((select end_reason = 'failed' from pg_temp.call_row(pg_temp.c('k5'))), 'C4 the phones could not connect: failed');
select pg_temp.ok((select count(*) from public.calls where pg_temp.uid('e1') in (caller_id, callee_id) and status = 'ended' and duration_seconds is not null and answered_at is null) = 0, 'C5 unanswered calls have no length');

-- D. A call left ringing (a phone lost signal) is closed after 90 seconds, so nobody stays "busy".
select pg_temp.start('e1', 'e2', 'k6');
reset role; update public.calls set started_at = now() - interval '2 minutes' where id = pg_temp.c('k6'); set local role authenticated;
select pg_temp.as_user('e2');
select pg_temp.ok((select public.answer_call(pg_temp.c('k6'))) = 'ended', 'D1 answering a call that rang out too long: too late');
select pg_temp.ok((select status = 'ended' and end_reason = 'missed' from pg_temp.call_row(pg_temp.c('k6'))), 'D2 it is saved as missed');
select pg_temp.start('e1', 'e2', 'k7');
reset role; update public.calls set started_at = now() - interval '2 minutes' where id = pg_temp.c('k7'); set local role authenticated;
select pg_temp.start('e1', 'e2', 'k8');
select pg_temp.ok((select end_reason = 'missed' from pg_temp.call_row(pg_temp.c('k7'))) and (select status = 'ringing' from pg_temp.call_row(pg_temp.c('k8'))),
  'D3 a new call closes an old ringing one first');
select public.end_call(pg_temp.c('k8'));

-- E. The 0075 rules, at every step.
select pg_temp.as_user('e1');
select pg_temp.ok(pg_temp.refused($$select public.start_call(current_setting('t.c41')::uuid)$$, 'call_not_accepted'), 'E1 a message request not accepted yet: cannot call');
select pg_temp.as_user('e3');
select pg_temp.ok(pg_temp.refused($$select public.start_call(pg_temp.chat('e1','e2'))$$, 'call_not_in_chat'), 'E2 a stranger cannot call using someone else''s chat');
select pg_temp.as_user('');
select pg_temp.ok(pg_temp.refused($$select public.start_call(pg_temp.chat('e1','e2'))$$, 'call_not_signed_in'), 'E3 not signed in: cannot call');
select pg_temp.start('e1', 'e6', 'k9');
reset role; insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('e6'), pg_temp.uid('e1')); set local role authenticated;
select pg_temp.as_user('e6');
select pg_temp.ok((select public.answer_call(pg_temp.c('k9'))) = 'blocked', 'E4 blocked while it was ringing: Answer is refused');
select pg_temp.ok((select status = 'ended' and end_reason = 'failed' from pg_temp.call_row(pg_temp.c('k9'))), 'E5 and the call ends, so the caller stops ringing');
select pg_temp.as_user('e1');
select pg_temp.ok(pg_temp.refused($$select public.start_call(pg_temp.chat('e1','e6'))$$, 'call_blocked'), 'E6 blocked: cannot call again');
select pg_temp.start('e1', 'e2', 'k10');
reset role; select pg_temp.set_switch('voice_calls', 'off'); set local role authenticated;
select pg_temp.as_user('e2');
select pg_temp.ok((select public.answer_call(pg_temp.c('k10'))) = 'calls_off', 'E7 calls switched Off while ringing: Answer is refused');
reset role; select pg_temp.set_switch('voice_calls', 'everyone'); set local role authenticated;

-- F. Members cannot write to the call tables directly, and the server key cannot read them.
select pg_temp.as_user('e1');
select pg_temp.ok(pg_temp.refused($$insert into public.call_signals (call_id, sender_id, kind) values (pg_temp.c('k1'), pg_temp.uid('e1'), 'ice')$$, 'permission denied'), 'F1 no direct writing of handshake notes');
select pg_temp.ok(pg_temp.refused($$update public.calls set status = 'connected' where id = pg_temp.c('k2')$$, 'permission denied'), 'F2 no direct changing of a call');
select pg_temp.ok(pg_temp.refused($$insert into public.calls (conversation_id, caller_id, callee_id) values (pg_temp.chat('e1','e2'), pg_temp.uid('e1'), pg_temp.uid('e2'))$$, 'permission denied'), 'F3 no direct adding of a call');
reset role;
select pg_temp.ok(not has_table_privilege('service_role', 'public.call_signals', 'select') and not has_table_privilege('anon', 'public.call_signals', 'select'), 'F4 the server key and visitors cannot read handshake notes');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.call_signals'::regclass), 'F5 row level security is on');
select pg_temp.ok(not has_function_privilege('anon', 'public.start_call(uuid)', 'execute') and not has_function_privilege('anon', 'public.end_call(uuid,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.close_stale_calls(uuid[])', 'execute'), 'F6 visitors cannot use the call steps; nobody can call the clean-up directly');

-- G. Too many call attempts.
set local role authenticated;
do $$ declare i int; k uuid; begin
  for i in 1..20 loop
    perform pg_temp.as_user('e8'); k := public.start_call(pg_temp.chat('e8','e9')); perform public.end_call(k);
  end loop;
end $$;
select pg_temp.as_user('e8');
select pg_temp.ok(pg_temp.refused($$select public.start_call(pg_temp.chat('e8','e9'))$$, 'call_too_many'), 'G1 the 21st call in 10 minutes is refused');

-- H. Nothing else changed.
reset role;
select pg_temp.ok((select count(*)::text from public.direct_messages) = current_setting('t.msgs_before'), 'H1 no chat message was added or removed by calls');

rollback;
