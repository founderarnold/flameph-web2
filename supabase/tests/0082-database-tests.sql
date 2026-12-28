\set ON_ERROR_STOP 1
-- 0082 database tests: counting opened share links. Each line prints "ok: <case>".
-- Run on a LOCAL copy built from migrations 0001-0082, never on the live database. One transaction, rolled back.
-- People (ids ...0082xN): v1 and v2 share links, v3 only visits.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000082000' || n)::uuid, 'v' || n || '82@x.test', now(), '{}', now() from generate_series(1, 3) n;
create or replace function pg_temp.uid(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000082000' || n)::uuid $$;
create or replace function pg_temp.code(n int) returns text language sql security definer as $$ select member_code from public.profiles where id = pg_temp.uid(n) $$;
create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when who ~ '^\d$' then pg_temp.uid(who::int)::text else '' end, true);
  execute case who when 'anon' then 'set local role anon' when 'service' then 'set local role service_role' else 'set local role authenticated' end;
end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when insufficient_privilege then return true; when others then return sqlerrm = 'bad_input'; end $$;

insert into public.businesses (id, owner_id, name, slug) values ('00000000-0000-0000-0000-000000820b01', pg_temp.uid(2), 'Sample 82', 'sample-82');
insert into public.share_campaigns (id, sponsor_id, business_id, site, title, blurb, dest_url, visit_points, allocation, period, status)
values ('00000000-0000-0000-0000-000000820c01', pg_temp.uid(2), '00000000-0000-0000-0000-000000820b01', 'flameph', 'Sample offer', 'A sample offer.', 'https://www.flameph.org/x', 1, 10, public.share_period(), 'active');
insert into public.share_links (token, campaign_id, member_id) values ('abcdefgh82', '00000000-0000-0000-0000-000000820c01', pg_temp.uid(1));

select pg_temp.act('anon');
select pg_temp.ok(pg_temp.refused($$select public.share_open_record('invite', 'FP-1', null, repeat('a', 64))$$), 'a visitor cannot count directly');
select pg_temp.ok(pg_temp.refused('select * from public.share_link_opens'), 'a visitor cannot read the numbers');
select pg_temp.ok(pg_temp.refused('select * from public.share_open_totals()'), 'a visitor cannot read totals');
select pg_temp.act('1');
select pg_temp.ok(pg_temp.refused($$select public.share_open_record('invite', 'FP-1', null, repeat('a', 64))$$), 'a member cannot count directly');
select pg_temp.ok(pg_temp.refused($$insert into public.share_link_opens values (pg_temp.uid(1), 'invite', 'FP-1', current_date, 99)$$), 'a member cannot write numbers');

reset role;
create temp table k as select pg_temp.code(1) c1, pg_temp.code(2) c2; grant select on k to service_role, authenticated;
select pg_temp.act('service');
select pg_temp.ok(public.share_open_record('invite', (select c1 from k), null, repeat('a', 64)), 'a signed-out person counts');
select pg_temp.ok(not public.share_open_record('invite', (select c1 from k), null, repeat('a', 64)), 'the same person the same day does not count again');
select pg_temp.ok(public.share_open_record('invite', lower((select c1 from k)), pg_temp.uid(3), repeat('b', 64)), 'another member counts, small letters are fine');
select pg_temp.ok(not public.share_open_record('invite', (select c1 from k), pg_temp.uid(1), repeat('c', 64)), 'the owner of the link does not count');
select pg_temp.ok(public.share_open_record('offer', 'abcdefgh82', null, repeat('d', 64)), 'an offer link counts for the sharer');
select pg_temp.ok(not public.share_open_record('offer', 'nosuchcode', null, repeat('e', 64)), 'an unknown link does not count');
select pg_temp.ok(not public.share_open_record('invite', 'FP-999999999', null, repeat('e', 64)), 'an unknown member code does not count');
select pg_temp.ok(pg_temp.refused($$select public.share_open_record('post', 'abcd', null, repeat('f', 64))$$), 'an unknown kind is refused');
select pg_temp.ok(pg_temp.refused($$select public.share_open_record('offer', 'abcdefgh82', null, 'short')$$), 'a short code is refused');
reset role;
select pg_temp.ok((select count(*) = 0 from public.ad_metric_seen where fingerprint in (repeat('c', 64), repeat('e', 64))), 'nothing is kept for an open that does not count');
insert into public.share_link_opens values (pg_temp.uid(1), 'offer', 'abcdefgh82', (now() at time zone 'Asia/Manila')::date - 7, 5);
update public.share_link_opens set opens = 2000 where kind = 'invite' and member_id = pg_temp.uid(1);

select pg_temp.act('service');
select pg_temp.ok(not public.share_open_record('invite', (select c1 from k), null, repeat('g', 64)), 'no more than 2,000 a day per link');
select pg_temp.act('1');
select pg_temp.ok((select opens = 6 and week_opens = 1 from public.share_open_totals() where kind = 'offer'), 'totals: all time and the last 7 days');
select pg_temp.ok((select count(*) = 2 from public.share_open_totals()), 'one line per link');
select pg_temp.act('2');
select pg_temp.ok((select count(*) = 0 from public.share_open_totals()), 'a member never sees another member''s totals');
select pg_temp.ok((select count(*) = 0 from public.share_link_opens), 'a member never sees another member''s rows');
reset role;
delete from auth.users where id = pg_temp.uid(1);
select pg_temp.ok((select count(*) = 0 from public.share_link_opens), 'deleting a member deletes their numbers');
rollback;
\echo 'ALL OK (0082)'
