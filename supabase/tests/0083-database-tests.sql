\set ON_ERROR_STOP 1
-- 0083 database tests: the property pilot. Each line prints "ok: <case>".
-- Run on a LOCAL copy built from migrations 0001-0083, never on the live database. One transaction, rolled back.

begin;
create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin execute 'set local role ' || who; end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return 'none'; exception when others then return case when sqlstate = '42501' then 'denied' else sqlerrm end; end $$;
create or replace function pg_temp.broker(until_days int) returns void language sql as $$
  insert into public.settings (key, value) values ('real_estate_partner', jsonb_build_object('broker_name', 'Sample Broker', 'prc_no', '0000000',
    'confirmed_on', current_date::text, 'valid_until', (current_date + until_days)::text))
  on conflict (key) do update set value = excluded.value $$;
delete from public.settings where key = 'real_estate_partner';

insert into public.property_listings (title, property_type, offer, price, price_on, province, city, admin_note)
values ('Sample shop space', 'Commercial space', 'lease', 25000, current_date - 1, 'Pampanga', 'Angeles City', 'office only');
select pg_temp.ok((select code ~ '^RE-\d{4}$' and status = 'draft' from public.property_listings), 'a new property is a draft with its own number');

select pg_temp.act('anon');
select pg_temp.ok((select count(*) = 0 from (select id from public.property_listings) x), 'a visitor cannot see a draft');
select pg_temp.ok(pg_temp.err('select admin_note from public.property_listings') = 'denied', 'a visitor cannot read the office note');
select pg_temp.ok(pg_temp.err($$insert into public.property_listings (title, property_type, offer, province, city) values ('Hacked', 'x', 'sale', 'aa', 'bb')$$) = 'denied', 'a visitor cannot post');
select pg_temp.act('authenticated');
select pg_temp.ok(pg_temp.err($$insert into public.property_listings (title, property_type, offer, province, city) values ('Hacked', 'xx', 'sale', 'aa', 'bb')$$) = 'denied', 'a member cannot post');
select pg_temp.ok(pg_temp.err($$update public.property_listings set status = 'live'$$) = 'denied', 'a member cannot publish');
reset role;

select pg_temp.ok(pg_temp.err($$update public.property_listings set status = 'live'$$) = 'needs_photo', 'going live needs a photo');
update public.property_listings set photos = '{property-photos/a.jpg}';
select pg_temp.ok(pg_temp.err($$update public.property_listings set status = 'live'$$) = 'needs_description', 'going live needs a description');
update public.property_listings set description = 'A clean corner space beside the market.';
select pg_temp.ok(pg_temp.err($$update public.property_listings set status = 'live'$$) = 'needs_check', 'going live needs a checked date');
select pg_temp.ok(pg_temp.err($$update public.property_listings set checked_on = current_date + 3$$) = 'date_in_future', 'a checked date cannot be in the future');
update public.property_listings set checked_on = current_date - 1;
select pg_temp.ok(pg_temp.err($$update public.property_listings set status = 'live'$$) = 'needs_broker', 'going live needs broker details');
select pg_temp.broker(-1);
select pg_temp.ok(pg_temp.err($$update public.property_listings set status = 'live'$$) = 'needs_broker', 'an expired license blocks new properties');
select pg_temp.broker(100);
select pg_temp.ok(pg_temp.err($$update public.property_listings set status = 'live', price_on = null$$) = 'needs_price_date', 'a price needs its date');
update public.property_listings set status = 'live', code = 'RE-9999';
select pg_temp.ok((select status = 'live' and published_at is not null and code <> 'RE-9999' from public.property_listings), 'goes live when complete, and its number never changes');
select pg_temp.broker(-1);
select pg_temp.ok(pg_temp.err($$update public.property_listings set checked_on = current_date - 1$$) = 'none', 'a live property can still be edited after expiry');

select pg_temp.act('anon');
select pg_temp.ok((select count(*) = 1 from (select id from public.property_listings) x), 'a visitor sees a live property');
reset role;
update public.property_listings set status = 'hidden';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) = 0 from (select id from public.property_listings) x), 'a hidden property disappears');
reset role;

insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-000000083001', 'p83@x.test', now());
insert into public.businesses (id, owner_id, name, slug) values ('00000000-0000-0000-0000-000000830b01', '00000000-0000-0000-0000-000000083001', 'Sample 83', 'sample-83');
create or replace function pg_temp.camp(u text) returns text language sql as $$ select pg_temp.err(format($f$insert into public.share_campaigns (sponsor_id, business_id, site, title, blurb, dest_url, visit_points, allocation, period, status)
  values ('00000000-0000-0000-0000-000000083001', '00000000-0000-0000-0000-000000830b01', 'flameph', 'Sample offer', 'A sample offer.', %L, 1, 10, public.share_period(), 'ended')$f$, u)) $$;
select pg_temp.ok(pg_temp.camp('https://www.flameph.org/real-estate-for-msmes/properties/RE-0001') = 'invalid', 'no points campaign for a property');
select pg_temp.ok(pg_temp.camp('https://flameph.org/real-estate-for-msmes?x=1') = 'invalid', 'no points campaign for the real estate page');
select pg_temp.ok(pg_temp.camp('https://www.flameph.org/members/sample-83') = 'none', 'other offers still work');
rollback;
