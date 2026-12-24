\set ON_ERROR_STOP 1
-- 0077 database tests: the call helper (relay) numbers and the monthly spend cap.
-- Run on a LOCAL copy built from migrations 0001-0077, never on the live database. One transaction, rolled back.
-- Each line prints "ok: <case>".
-- People (ids ...0077eN): e1 + e2 friends, e3 stranger, e7 admin.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000077' || lpad(x, 4, '0'))::uuid, x || '77@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['e1','e2','e3','e7']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 3), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-00000077%';

create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000077' || lpad(u, 4, '0'))::uuid $$;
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
create or replace function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'service_role', true); $$;
create or replace function pg_temp.months() returns public.call_relay_months language sql security definer as $$
  select * from public.call_relay_months where month = public.call_relay_month_of(now()) $$;
create or replace function pg_temp.connect(k uuid) returns void language plpgsql as $$
begin perform pg_temp.as_user('e2'); perform public.answer_call(k); end $$;
-- Make a call look like it has been on for some seconds (admin-only edit, for testing the minutes).
create or replace function pg_temp.age(k uuid, secs int) returns void language sql security definer as $$
  update public.calls set answered_at = now() - make_interval(secs => secs), started_at = now() - make_interval(secs => secs + 5) where id = k $$;
create or replace function pg_temp.set_cap(j jsonb) returns void language sql security definer as $$
  update public.settings set value = value || j where key = 'call_relay_cap' $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;
insert into public.roles (user_id, role) values (pg_temp.uid('e7'), 'admin');

set local role authenticated;
select pg_temp.as_user('e1');
select set_config('t.c12', public.start_conversation(pg_temp.uid('e2'))::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.c12')::uuid, 'Hello po!');
select pg_temp.as_user('e2');
insert into public.direct_messages (conversation_id, body) values (current_setting('t.c12')::uuid, 'Hi!');
reset role;
select pg_temp.set_switch('voice_calls', 'everyone');
select set_config('t.msgs_before', (select count(*)::text from public.direct_messages), true);

-- A. The cap setting and the locked table.
select pg_temp.ok((select (value ->> 'cap_php')::int = 500 and not is_public from public.settings where key = 'call_relay_cap'), 'A1 the cap is ₱500 and is not public');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.call_relay_months'::regclass), 'A2 row level security is ON for call_relay_months');
select pg_temp.ok(not has_table_privilege('anon', 'public.call_relay_months', 'select'), 'A3 visitors cannot read the numbers');
select pg_temp.ok(not has_table_privilege('authenticated', 'public.call_relay_months', 'insert,update,delete'), 'A4 members cannot write the numbers');
select pg_temp.ok(not has_table_privilege('service_role', 'public.call_relay_months', 'insert,delete'), 'A5 the server key cannot add or delete rows');
select pg_temp.ok(not has_function_privilege('anon', 'public.set_call_route(uuid,text)', 'execute'), 'A6 visitors cannot mark a route');
select pg_temp.ok(not has_function_privilege('anon', 'public.call_relay_state()', 'execute'), 'A7 visitors cannot read the cap state');
select pg_temp.ok((select count(*) = 0 from information_schema.columns where table_name = 'call_relay_months'
  and column_name ~ '(ip|addr|user|caller|callee|conversation|name)'), 'A8 the numbers table has no address, person or chat column');

-- B. A direct call.
set local role authenticated;
select pg_temp.start('e1', 'e2', 'k1');
select pg_temp.connect(pg_temp.c('k1'));
select pg_temp.as_user('e3');
select pg_temp.ok(public.set_call_route(pg_temp.c('k1'), 'relay') = 'not_found', 'B1 a stranger cannot mark the route');
select pg_temp.as_user('e1');
select pg_temp.ok(public.set_call_route(pg_temp.c('k1'), 'satellite') = 'bad_route', 'B2 only direct or relay');
select pg_temp.ok(public.set_call_route(pg_temp.c('k1'), 'direct') = 'ok', 'B3 marking direct is fine');
select public.end_call(pg_temp.c('k1'), null);
select pg_temp.ok((select route = 'direct' from pg_temp.call_row(pg_temp.c('k1'))), 'B4 the call stays direct');
select pg_temp.ok((select direct_calls = 1 and relay_calls = 0 and relay_seconds = 0 from pg_temp.months()), 'B5 counted as one direct call');
select pg_temp.ok(public.set_call_route(pg_temp.c('k1'), 'relay') = 'not_connected', 'B6 an ended call cannot be changed');

-- C. A call through the helper.
select pg_temp.start('e1', 'e2', 'k2');
select pg_temp.as_user('e1');
select pg_temp.ok(public.set_call_route(pg_temp.c('k2'), 'relay') = 'not_connected', 'C1 a ringing call cannot be marked');
select pg_temp.connect(pg_temp.c('k2'));
select pg_temp.ok(public.set_call_route(pg_temp.c('k2'), 'relay') = 'ok', 'C2 the other person marks it as through the helper');
select pg_temp.as_user('e1');
select pg_temp.ok(public.set_call_route(pg_temp.c('k2'), 'direct') = 'ok' and (select route = 'relay' from pg_temp.call_row(pg_temp.c('k2'))), 'C3 relay is never turned back to direct');
reset role; select pg_temp.age(pg_temp.c('k2'), 600); set local role authenticated;
select pg_temp.as_user('e7');
select pg_temp.ok((select (public.call_relay_state() ->> 'relay_minutes')::numeric >= 10), 'C4 a call still on through the helper already counts');
select pg_temp.as_user('e1');
select public.end_call(pg_temp.c('k2'), null);
select pg_temp.ok((select direct_calls = 1 and relay_calls = 1 and relay_seconds between 599 and 605 from pg_temp.months()), 'C5 counted once, with its 10 minutes');
select public.end_call(pg_temp.c('k2'), null);
select pg_temp.ok((select relay_calls = 1 from pg_temp.months()), 'C6 hanging up twice does not count twice');

-- D. An unanswered call is not counted.
select pg_temp.start('e1', 'e2', 'k3');
select public.end_call(pg_temp.c('k3'), null);
select pg_temp.ok((select direct_calls = 1 and relay_calls = 1 from pg_temp.months()), 'D1 a cancelled call is not counted');
select pg_temp.start('e1', 'e2', 'k4');
select pg_temp.connect(pg_temp.c('k4'));
select pg_temp.as_user('e1');
select public.end_call(pg_temp.c('k4'), 'failed');
select pg_temp.ok((select direct_calls = 1 and relay_calls = 1 from pg_temp.months()), 'D2 an answered call that never connected is not counted as direct');

-- E. Who sees what.
select pg_temp.as_user('e1');
select pg_temp.ok((select count(*) = 0 from public.call_relay_months), 'E1 a member cannot read the monthly numbers');
select pg_temp.ok(public.call_relay_state() = '{"state":"ok"}'::jsonb, 'E2 a member only learns ok / near / reached');
select pg_temp.as_user('e7');
select pg_temp.ok((select count(*) = 1 from public.call_relay_months), 'E3 an admin can read the monthly numbers');
select pg_temp.ok((select (s ->> 'cap_php')::numeric = 500 and (s ->> 'relay_calls')::int = 1 and s ? 'used_php' from (select public.call_relay_state() s) x), 'E4 an admin sees pesos used and the cap');
select pg_temp.as_user('');
select pg_temp.ok(public.call_relay_state() ->> 'state' = 'not_signed_in', 'E5 signed out: nothing');
reset role;
select pg_temp.as_service();
set local role service_role;
select pg_temp.ok((select public.call_relay_state() ? 'used_php'), 'E6 the server job can read the numbers (no chat or call content)');
select pg_temp.ok(pg_temp.refused($$select count(*) from public.calls$$, 'permission denied'), 'E7 the server key still cannot read calls');
reset role;
select set_config('request.jwt.claim.role', '', true);

-- F. Near and reached.
-- The estimate: 10 min through the helper x 100 kbit/s x 2 phones = 0.015 GB = USD 0.00075 = ₱0.045.
select pg_temp.as_user('e7');
select pg_temp.ok((select (s ->> 'gb')::numeric = 0.015 and (s ->> 'used_php')::numeric between 0.04 and 0.05 from (select public.call_relay_state() s) x), 'F1 the estimate matches the sum by hand (₱0.05 for 10 minutes)');
reset role; select pg_temp.set_cap('{"cap_php": 0.05}'); set local role authenticated;
select pg_temp.ok(public.call_relay_state() ->> 'state' = 'near', 'F2 over 80% of the cap = near');
reset role; select pg_temp.set_cap('{"cap_php": 0.04}'); set local role authenticated;
select pg_temp.ok(public.call_relay_state() ->> 'state' = 'reached', 'F3 at the cap = reached');
select pg_temp.as_user('e1');
select pg_temp.ok(public.call_relay_state() = '{"state":"reached"}'::jsonb, 'F4 members see reached');
reset role; select pg_temp.set_cap('{"cap_php": 0}'); set local role authenticated;
select pg_temp.ok(public.call_relay_state() ->> 'state' = 'reached', 'F5 a cap of ₱0 means no helper at all');
reset role; select pg_temp.set_cap('{"cap_php": 500}'); set local role authenticated;
insert into public.direct_messages (conversation_id, body) values (current_setting('t.c12')::uuid, 'Text chat still works');
select pg_temp.ok(true, 'F6 text chat still works at the cap');

-- G. Nothing else changed.
reset role;
select pg_temp.ok((select count(*)::int from public.direct_messages) = current_setting('t.msgs_before')::int + 1, 'G1 only the one test message was added');

rollback;
