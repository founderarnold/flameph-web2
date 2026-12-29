\set ON_ERROR_STOP 1
-- 0085 database tests: buyer details. Each line prints "ok: <case>".
-- Run on a LOCAL copy built from migrations 0001-0085, never on the live database. One transaction, rolled back.

begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return 'none'; exception when others then return case when sqlstate = '42501' then 'denied' else sqlstate end; end $$;

insert into auth.users (id, email) values ('a0000000-0000-4000-8000-000000000001', 'ana@sample.test'), ('a0000000-0000-4000-8000-000000000003', 'buyer@sample.test');
create or replace function pg_temp.ask() returns uuid language plpgsql as $$
declare s uuid; i uuid;
begin
  insert into public.submissions (type, name, email, mobile, data) values ('real-estate-property', 'Sample', 'x@sample.test', '0917 111 2222', '{}') returning id into s;
  select id into i from public.property_inquiries where submission_id = s; return i;
end $$;
create or replace function pg_temp.add(p_extra text default '', p_vals text default '') returns text language sql as $$
  select pg_temp.err(format('insert into public.property_buyers (inquiry_id, partner_id, buyer_id, payment, filled_by, details, key_id, consent_version%s) values (%L, %L, %L, %L, %L, %L, %L, %L%s)',
    p_extra, pg_temp.ask(), 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'pagibig', 'buyer', repeat('x', 60), 'abcdef123456', '2026-12-29', p_vals)) $$;

select pg_temp.ok(pg_temp.add() = 'none', 'a form is saved');
select pg_temp.ok((select delete_on = (now() at time zone 'Asia/Manila')::date + 180 from public.property_buyers), 'it is deleted after 180 days');
select pg_temp.ok(pg_temp.add(', delete_on', ', current_date + 400') = '23514', 'and can never be kept longer');
select pg_temp.ok(pg_temp.add(', property_code', ', ''x''') = '23514', 'a wrong property number is refused');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.property_buyers'::regclass), 'row level security is on');
set local role anon;
select pg_temp.ok(pg_temp.err('select 1 from public.property_buyers') = 'denied', 'visitors cannot read it');
reset role; set local role authenticated;
select pg_temp.ok(pg_temp.err('select 1 from public.property_buyers') = 'denied', 'members cannot read it');
select pg_temp.ok(pg_temp.err('delete from public.property_buyers') = 'denied', 'or change it');
reset role; set local role service_role;
select pg_temp.ok((select count(*) = 1 from public.property_buyers), 'the website server can');
reset role;
delete from auth.users where id = 'a0000000-0000-4000-8000-000000000001';
select pg_temp.ok((select partner_id is null from public.property_buyers), 'a partner who leaves loses the link to it');
delete from auth.users where id = 'a0000000-0000-4000-8000-000000000003';
select pg_temp.ok((select count(*) = 0 from public.property_buyers), 'a buyer who leaves takes it with them');
rollback;
