\set ON_ERROR_STOP 1
-- 0086 database tests: the partners' follow-up list. Each line prints "ok: <case>".
-- Run on a LOCAL copy built from migrations 0001-0086, never on the live database. One transaction, rolled back.

begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return 'none'; exception when others then return case when sqlstate = '42501' then 'denied' else sqlstate end; end $$;

insert into auth.users (id, email) values ('a0000000-0000-4000-8000-000000000001', 'ana@sample.test'), ('a0000000-0000-4000-8000-000000000003', 'buyer@sample.test');
insert into public.submissions (id, type, name, email, mobile, data) values ('b0000000-0000-4000-8000-000000000001', 'real-estate-property', 'Sample', 'x@sample.test', '0917 111 2222', '{}');
insert into public.property_buyers (id, inquiry_id, partner_id, buyer_id, payment, filled_by, details, key_id, consent_version)
  select 'c0000000-0000-4000-8000-000000000001', id, 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'bank', 'buyer', repeat('x', 60), 'abcdef123456', '2026-12-29' from public.property_inquiries where submission_id = 'b0000000-0000-4000-8000-000000000001';
insert into public.property_referrals (id, referrer_id, who, source, client_id, property_code) values ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'buyer', 'chat', 'a0000000-0000-4000-8000-000000000003', 'RE-0001');

create or replace function pg_temp.add(cols text, vals text) returns text language sql as $$
  select pg_temp.err(format('insert into public.partner_followups (partner_id, %s) values (''a0000000-0000-4000-8000-000000000001'', %s)', cols, vals)) $$;
select pg_temp.ok(pg_temp.add('buyer_id, next_on', '''c0000000-0000-4000-8000-000000000001'', current_date') = 'none', 'a buyer gets a date');
select pg_temp.ok(pg_temp.add('buyer_id', '''c0000000-0000-4000-8000-000000000001''') = '23505', 'once per buyer');
select pg_temp.ok(pg_temp.add('referral_id, next_on', '''d0000000-0000-4000-8000-000000000001'', current_date') = 'none', 'an introduction gets a date');
select pg_temp.ok(pg_temp.add('buyer_id, referral_id', '''c0000000-0000-4000-8000-000000000001'', ''d0000000-0000-4000-8000-000000000001''') = '23514', 'never both at once');
select pg_temp.ok(pg_temp.add('details, key_id, delete_on', 'repeat(''x'', 60), ''abcdef123456'', current_date + 100') = '23514', 'a person written down needs their yes');
select pg_temp.ok(pg_temp.add('agreed_at, delete_on', 'now(), current_date + 100') = '23514', 'and their details');
select pg_temp.ok(pg_temp.add('details, key_id, agreed_at', 'repeat(''x'', 60), ''abcdef123456'', now()') = '23514', 'and a day to be deleted');
select pg_temp.ok(pg_temp.add('details, key_id, agreed_at, delete_on', 'repeat(''x'', 60), ''abcdef123456'', now(), current_date + 400') = '23514', 'within 180 days');
select pg_temp.ok(pg_temp.add('details, key_id, agreed_at, delete_on', 'repeat(''x'', 60), ''abcdef123456'', now(), current_date + 170') = 'none', 'then it is saved');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.partner_followups'::regclass), 'row level security is on');
set local role anon;
select pg_temp.ok(pg_temp.err('select 1 from public.partner_followups') = 'denied', 'visitors cannot read it');
reset role; set local role authenticated;
select pg_temp.ok(pg_temp.err('select 1 from public.partner_followups') = 'denied', 'members cannot read it');
select pg_temp.ok(pg_temp.err('update public.partner_followups set next_on = current_date') = 'denied', 'or change it');
reset role; set local role service_role;
select pg_temp.ok((select count(*) = 3 from public.partner_followups), 'the website server can');
reset role;
delete from public.property_buyers;
select pg_temp.ok((select count(*) = 2 from public.partner_followups), 'deleting the buyer details removes the follow-up');
delete from auth.users where id = 'a0000000-0000-4000-8000-000000000001';
select pg_temp.ok((select count(*) = 0 from public.partner_followups), 'a partner who leaves takes the list with them');
rollback;
