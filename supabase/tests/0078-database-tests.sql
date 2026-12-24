\set ON_ERROR_STOP 1
-- 0078 database tests: call spending warnings and play-safe stop.
-- Run on a LOCAL copy built from migrations 0001-0078, never on the live database. One transaction, rolled back.
-- Each line prints "ok: <case>".
-- People (ids ...0078eN): e1 + e2 friends, e3 stranger, e7 admin.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000078' || lpad(x, 4, '0'))::uuid, x || '78@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['e1','e2','e3','e7']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 3), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-00000078%';

create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000078' || lpad(u, 4, '0'))::uuid $$;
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
create or replace function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'service_role', true); $$;
create or replace function pg_temp.not_service() returns void language sql as $$ select set_config('request.jwt.claim.role', '', true); $$;
create or replace function pg_temp.set_cap(j jsonb) returns void language sql security definer as $$
  update public.settings set value = value || j where key = 'call_relay_cap' $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;
insert into public.roles (user_id, role) values (pg_temp.uid('e7'), 'admin');
-- 10 minutes through the helper this month = about ₱0.045 (see the 0077 tests).
insert into public.call_relay_months (month, relay_calls, relay_seconds) values (public.call_relay_month_of(now()), 1, 600);

-- A. What was added, and that it stays locked.
select pg_temp.ok((select value -> 'warn_steps' = '[0.5, 0.75, 0.9]'::jsonb from public.settings where key = 'call_relay_cap'), 'A1 warnings at 50%, 75% and 90%');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.call_relay_months'::regclass), 'A2 row level security still ON');
select pg_temp.ok(not has_function_privilege('authenticated', 'public.mark_relay_warning(text)', 'execute') and not has_function_privilege('anon', 'public.mark_relay_warning(text)', 'execute'), 'A3 members and visitors cannot mark warnings');
select pg_temp.ok(not has_table_privilege('authenticated', 'public.call_relay_months', 'update'), 'A4 members still cannot change the numbers');

-- B. Each warning goes out once a month.
select pg_temp.as_service();
set local role service_role;
select pg_temp.ok(public.mark_relay_warning('50'), 'B1 the 50% warning is marked the first time');
select pg_temp.ok(not public.mark_relay_warning('50'), 'B2 ...and not again (no second warning)');
select pg_temp.ok(public.mark_relay_warning('75'), 'B3 the 75% warning is separate');
select pg_temp.ok(not public.mark_relay_warning('33'), 'B4 only 50, 75, 90 or 100');
reset role; select pg_temp.not_service();

-- C. Percent and state words.
set local role authenticated;
reset role; select pg_temp.set_cap('{"cap_php": 0.1}'); set local role authenticated;
select pg_temp.as_user('e7');
select pg_temp.ok((select s ->> 'state' = 'ok' and (s ->> 'pct')::numeric between 44 and 46 from (select public.call_relay_state() s) x), 'C1 45% of the cap = ok');
select pg_temp.ok((select (s -> 'warned_steps') ? '50' and (s -> 'warned_steps') ? '75' from (select public.call_relay_state() s) x), 'C2 the admin sees which warnings went out');
reset role; select pg_temp.set_cap('{"cap_php": 0.075}'); set local role authenticated;
select pg_temp.ok(public.call_relay_state() ->> 'state' = 'near', 'C3 60% of the cap = near (helper still allowed)');
reset role; select pg_temp.set_cap('{"cap_php": 0.045}'); set local role authenticated;
select pg_temp.ok(public.call_relay_state() ->> 'state' = 'reached', 'C4 at the cap = reached');
select pg_temp.as_user('e1');
select pg_temp.ok(public.call_relay_state() = '{"state":"reached"}'::jsonb, 'C5 members only see the state word');
reset role; select pg_temp.set_cap('{"cap_php": 500}'); set local role authenticated;
select pg_temp.ok(public.call_relay_state() = '{"state":"ok"}'::jsonb, 'C6 back under the cap = ok');

-- D. Numbers missing: play safe.
reset role;
alter table public.calls disable trigger calls_count_route;
set local role authenticated;
select pg_temp.ok(public.call_relay_state() ->> 'state' = 'unknown', 'D1 counting switched off = unknown (no helper passes)');
reset role;
alter table public.calls enable trigger calls_count_route;
create temp table cap_copy as select * from public.settings where key = 'call_relay_cap';
delete from public.settings where key = 'call_relay_cap';
set local role authenticated;
select pg_temp.ok(public.call_relay_state() ->> 'state' = 'unknown', 'D2 cap setting missing = unknown (no helper passes)');
reset role;
insert into public.settings select * from cap_copy;
set local role authenticated;
select pg_temp.ok(public.call_relay_state() ->> 'state' = 'ok', 'D3 numbers back = ok');

rollback;
