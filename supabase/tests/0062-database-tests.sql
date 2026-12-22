\set ON_ERROR_STOP 1
-- 0062 database tests: Calculators Plus. Run on a LOCAL copy built from migrations 0001-0062, never on the live
-- database. Everything runs in one transaction and is rolled back. R has 100+ points, P has none, S is someone else.
begin;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000062a1', 'r62@x.test', now()),
 ('00000000-0000-0000-0000-0000000062a2', 'p62@x.test', now()),
 ('00000000-0000-0000-0000-0000000062a3', 's62@x.test', now());
-- R: 7 growth milestones (15 each) = 105 points earned.
insert into public.member_milestones (user_id, key) select '00000000-0000-0000-0000-0000000062a1', 'test62:' || g from generate_series(1, 7) g;

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create or replace function pg_temp.as_member(u text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;

set local role authenticated;
select pg_temp.as_member('00000000-0000-0000-0000-0000000062a1');
insert into public.calculator_results (calculator, title, inputs, outputs) values ('break-even', 'Milk tea stall', '{"price": 99}', '{"unitsPerDay": 42}');
select pg_temp.ok((select count(*) = 1 from public.calculator_results), 'a member with 100+ points saves a result');
select pg_temp.ok(pg_temp.fails($$insert into public.calculator_results (calculator, title, shared) values ('roi', 'x', true)$$), 'a new result cannot start shared');
select pg_temp.ok(pg_temp.fails($$insert into public.calculator_results (user_id, calculator, title) values ('00000000-0000-0000-0000-0000000062a3', 'roi', 'x')$$), 'no saving for someone else');
select pg_temp.ok(pg_temp.fails($$update public.calculator_results set title = 'changed'$$) or (select title = 'Milk tea stall' from public.calculator_results), 'no direct changes');
select pg_temp.ok((select public.share_calculator_result(id, true) from public.calculator_results limit 1), 'the owner turns sharing on');
select pg_temp.ok((select shared from public.calculator_results limit 1), 'now shared');
insert into public.calculator_results (calculator, title) select 'roi', 'r' || g from generate_series(1, 59) g;
select pg_temp.ok(pg_temp.fails($$insert into public.calculator_results (calculator, title) values ('roi', 'one too many')$$), 'at most 60 saved results');

select pg_temp.as_member('00000000-0000-0000-0000-0000000062a2');
select pg_temp.ok(pg_temp.fails($$insert into public.calculator_results (calculator, title) values ('roi', 'x')$$), 'under 100 points: cannot save');
select pg_temp.ok((select count(*) = 0 from public.calculator_results), 'others'' results are not visible, even shared ones');
select pg_temp.ok(pg_temp.fails($$select public.share_calculator_result((select id from public.calculator_results limit 1), true)$$), 'cannot share someone else''s');
delete from public.calculator_results;

select pg_temp.as_member('00000000-0000-0000-0000-0000000062a1');
select pg_temp.ok((select count(*) = 60 from public.calculator_results), 'another member cannot delete them');
delete from public.calculator_results where title = 'r1';
select pg_temp.ok((select count(*) = 59 from public.calculator_results), 'the owner deletes their own');
reset role;
set local role anon;
select pg_temp.ok(pg_temp.fails($$select * from public.calculator_results$$), 'signed-out visitors cannot read the table');
reset role;
\echo 'ALL 0062 TESTS PASSED'
rollback;
