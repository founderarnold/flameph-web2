\set ON_ERROR_STOP 1
-- 0087 database tests: book a viewing. Each line prints "ok: <case>".
-- Run on a LOCAL copy built from migrations 0001-0087, never on the live database. One transaction, rolled back.

begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return 'none'; exception when others then return case when sqlstate = '42501' then 'denied' else sqlstate end; end $$;

insert into auth.users (id, email) values ('a0000000-0000-4000-8000-000000000001', 'ana@sample.test'), ('a0000000-0000-4000-8000-000000000003', 'buyer@sample.test');
create or replace function pg_temp.add(cols text default '', vals text default '', code text default 'RE-0001', buyer text default 'a0000000-0000-4000-8000-000000000003') returns text language sql as $$
  select pg_temp.err(format('insert into public.property_viewings (property_code, host_id, buyer_id, day, part, details, key_id%s) values (%L, ''a0000000-0000-4000-8000-000000000001'', %L, current_date + 3, ''morning'', repeat(''x'', 60), ''abcdef123456''%s)', cols, code, buyer, vals)) $$;

select pg_temp.ok(pg_temp.add() = 'none', 'a buyer asks for a day');
select pg_temp.ok(pg_temp.add() = '23505', 'one open viewing per property');
select pg_temp.ok(pg_temp.add(code => 'RE-0002') = 'none', 'another property is fine');
select pg_temp.ok(pg_temp.add(code => 'RE-0003', buyer => 'a0000000-0000-4000-8000-000000000001') = '23514', 'nobody books with themselves');
select pg_temp.ok(pg_temp.err('update public.property_viewings set status = ''confirmed''') = '23514', 'confirming needs a time');
select pg_temp.ok(pg_temp.err('update public.property_viewings set status = ''confirmed'', at_time = ''23:00''') = '23514', 'in the daytime');
select pg_temp.ok(pg_temp.err('update public.property_viewings set status = ''confirmed'', at_time = ''10:00''') = 'none', 'then it is confirmed');
select pg_temp.ok(pg_temp.err('update public.property_viewings set status = ''cancelled''') = '23514', 'a cancelled one says who ended it');
select pg_temp.ok(pg_temp.err('update public.property_viewings set status = ''cancelled'', ended_by = ''buyer'' where property_code = ''RE-0001''') = 'none', 'the buyer cancels');
select pg_temp.ok(pg_temp.add() = 'none', 'and may ask again');
select pg_temp.ok(pg_temp.err('update public.property_viewings set status = ''done'' where property_code = ''RE-0002''') = 'none' and pg_temp.add(code => 'RE-0002') = 'none', 'after the day passed, the buyer may ask again');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.property_viewings'::regclass), 'row level security is on');
set local role anon;
select pg_temp.ok(pg_temp.err('select 1 from public.property_viewings') = 'denied', 'visitors cannot read it');
reset role; set local role authenticated;
select pg_temp.ok(pg_temp.err('select 1 from public.property_viewings') = 'denied', 'members cannot read it');
select pg_temp.ok(pg_temp.err('update public.property_viewings set day = current_date') = 'denied', 'or change it');
reset role; set local role service_role;
select pg_temp.ok((select count(*) = 4 from public.property_viewings), 'the website server can');
reset role;
delete from auth.users where id = 'a0000000-0000-4000-8000-000000000003';
select pg_temp.ok((select count(*) = 0 from public.property_viewings), 'a buyer who leaves takes their viewings with them');
rollback;
