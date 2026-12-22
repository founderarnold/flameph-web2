\set ON_ERROR_STOP 1
-- 0063 database tests: Share and earn. Run on a LOCAL copy built from migrations 0001-0063, never on the live database.
-- Everything runs in one transaction and is rolled back.
-- People: S sponsors (Pro tier, owns a public business), F is on the free tier with a public business, A shares,
-- B and C visit or buy, U has not confirmed their email.

begin;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000063a1', 's63@x.test', now()),
 ('00000000-0000-0000-0000-0000000063a2', 'f63@x.test', now()),
 ('00000000-0000-0000-0000-0000000063a3', 'a63@x.test', now()),
 ('00000000-0000-0000-0000-0000000063a4', 'b63@x.test', now()),
 ('00000000-0000-0000-0000-0000000063a5', 'c63@x.test', now()),
 ('00000000-0000-0000-0000-0000000063a9', 'u63@x.test', null);
update public.profiles set status = 'active' where id::text like '00000000-0000-0000-0000-0000000063a%';
update public.profiles set tier = 'pro' where id = '00000000-0000-0000-0000-0000000063a1';
insert into public.businesses (id, owner_id, name, slug) values
 ('00000000-0000-0000-0000-0000000063b1', '00000000-0000-0000-0000-0000000063a1', 'Sponsor Biz', 'sponsor-biz-63'),
 ('00000000-0000-0000-0000-0000000063b2', '00000000-0000-0000-0000-0000000063a2', 'Free Biz', 'free-biz-63');
update public.businesses set published = true, publication_status = 'published', lifecycle_status = 'approved', risk_level = 'low'
 where id::text like '00000000-0000-0000-0000-0000000063b%';

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create or replace function pg_temp.bal(u text) returns bigint language sql as $$ select balance from public.member_points_raw(u::uuid) $$;
create or replace function pg_temp.create(alloc int, site text default 'flameph', url text default 'https://www.flameph.org/directory/sponsor-biz-63',
  v int default 2, s int default 0, who text default '00000000-0000-0000-0000-0000000063a1', biz text default '00000000-0000-0000-0000-0000000063b1')
returns table (result text, id uuid) language sql as $$
  select * from public.share_campaign_create(who::uuid, biz::uuid, site, 'Pizza Negosyo Package', 'A real package you can start this month.', url, v, s, alloc) $$;
create or replace function pg_temp.conf(patch jsonb) returns void language sql as $$
  update public.settings set value = value || patch where key = 'share_earn' $$;
\set S '''00000000-0000-0000-0000-0000000063a1'''
\set F '''00000000-0000-0000-0000-0000000063a2'''
\set A '''00000000-0000-0000-0000-0000000063a3'''
\set B '''00000000-0000-0000-0000-0000000063a4'''
\set C '''00000000-0000-0000-0000-0000000063a5'''
\set U '''00000000-0000-0000-0000-0000000063a9'''

\echo '--- 1. switch, allowance, sponsor rules'
select pg_temp.ok((select result from pg_temp.create(1000)) = 'off', 'nothing works while the switch is off');
select pg_temp.conf('{"on": true}');
select pg_temp.ok((select monthly = 15000 and left_this_month = 15000 from public.share_allowance(:S::uuid)), 'Pro gets the Pro allowance');
select pg_temp.ok((select monthly = 0 from public.share_allowance(:F::uuid)), 'free tier gets no allowance');
select pg_temp.ok((select result from pg_temp.create(100, who => :F, biz => '00000000-0000-0000-0000-0000000063b2')) = 'no_allowance', 'free tier cannot sponsor');
select pg_temp.ok((select result from pg_temp.create(100, biz => '00000000-0000-0000-0000-0000000063b2')) = 'not_your_business', 'only your own business');
select pg_temp.ok((select result from pg_temp.create(15001)) = 'over_allowance', 'cannot allocate more than the allowance');
select pg_temp.ok((select result from pg_temp.create(100, s => 50)) = 'invalid', 'sale rewards only on MarketplacePH');
select pg_temp.ok((select result from pg_temp.create(100, site => 'marketplaceph')) = 'invalid', 'the link must be on the chosen site');
select id as c1 from pg_temp.create(1000) \gset
select pg_temp.ok((select left_this_month = 14000 from public.share_allowance(:S::uuid)), 'allocation comes out of the allowance');
select pg_temp.ok(not exists (select 1 from public.ecosystem_point_events where user_id = :S::uuid and client = 'share'), 'the sponsor''s own points are untouched');

\echo '--- 2. review and links'
select pg_temp.ok((select result from public.share_link(:A::uuid, :'c1'::uuid)) = 'inactive', 'no link before approval');
select pg_temp.ok(public.share_campaign_review(:S::uuid, :'c1'::uuid, true) = 'active', 'admin approves');
select pg_temp.ok((select result from public.share_link(:S::uuid, :'c1'::uuid)) = 'own', 'sponsor cannot share their own campaign');
select pg_temp.ok((select result from public.share_link(:U::uuid, :'c1'::uuid)) = 'unverified', 'unconfirmed member cannot share');
select token as t1 from public.share_link(:A::uuid, :'c1'::uuid, repeat('a', 64)) \gset
select pg_temp.ok((select token from public.share_link(:A::uuid, :'c1'::uuid)) = :'t1', 'one reusable link per member and campaign');
select pg_temp.ok((select used_today = 1 from public.share_link(:A::uuid, :'c1'::uuid)), 'the same campaign counts once a day');

\echo '--- 3. verified visits'
select pg_temp.ok((select result from public.share_visit(:'t1', :A::uuid)) = 'self', 'own visit earns nothing');
select pg_temp.ok((select result from public.share_visit(:'t1', :S::uuid)) = 'own', 'sponsor visit earns nothing');
select pg_temp.ok((select result from public.share_visit(:'t1', :U::uuid)) = 'unverified', 'unconfirmed visitor earns nothing');
select pg_temp.ok((select result from public.share_visit(:'t1', null)) = 'unverified', 'signed-out visitor earns nothing');
select pg_temp.ok((select result from public.share_visit(:'t1', :C::uuid, repeat('a', 64))) = 'same_device', 'same device as the sharer earns nothing');
select pg_temp.bal(:A) as a0 \gset
select pg_temp.ok((select result = 'added' and points = 2 from public.share_visit(:'t1', :B::uuid)), 'a verified visit adds 2 pending');
select pg_temp.ok(pg_temp.bal(:A) = :a0, 'pending points are not in the balance');
select pg_temp.ok((select result from public.share_visit(:'t1', :B::uuid)) = 'repeat_week', 'same person, same week: nothing more');
select pg_temp.ok((select pending = 2 and left_in_pool = 998 from public.share_campaign_totals(:'c1'::uuid)), 'the pool shows 2 promised');

\echo '--- 4. daily limit and empty pool'
select pg_temp.conf('{"daily_campaigns": 1}');
select id as c2 from pg_temp.create(10, v => 5) \gset
select public.share_campaign_review(:S::uuid, :'c2'::uuid, true);
select pg_temp.ok((select result from public.share_link(:A::uuid, :'c2'::uuid)) = 'daily_limit', 'daily limit of distinct campaigns');
select token as t2 from public.share_link(:B::uuid, :'c2'::uuid) \gset
select pg_temp.ok((select result from public.share_visit(:'t2', :A::uuid)) = 'added', 'first visit fits the pool');
select pg_temp.ok((select result from public.share_visit(:'t2', :C::uuid)) = 'added', 'second visit fills the pool');
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000063a6', 'd63@x.test', now());
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000063a6';
select pg_temp.ok((select result from public.share_visit(:'t2', '00000000-0000-0000-0000-0000000063a6'::uuid)) = 'pool_empty', 'an empty pool gives nothing');
select pg_temp.conf('{"daily_campaigns": 5}');

\echo '--- 5. sales on MarketplacePH'
select id as c3 from pg_temp.create(500, site => 'marketplaceph', url => 'https://www.marketplaceph.com/listing/abc', v => 2, s => 50) \gset
select public.share_campaign_review(:S::uuid, :'c3'::uuid, true);
select token as t3 from public.share_link(:A::uuid, :'c3'::uuid) \gset
select public.share_visit(:'t3', :B::uuid);
select pg_temp.ok((select result = 'added' and points = 48 from public.share_sale(:'t3', :B::uuid, 'order-1', now())), 'sale after a rewarded visit adds the difference (2 + 48 = 50)');
select pg_temp.ok((select result from public.share_sale(:'t3', :B::uuid, 'order-1', now())) = 'duplicate', 'the same order counts once');
select pg_temp.ok((select result = 'added' and points = 50 from public.share_sale(:'t3', :C::uuid, 'order-2', now())), 'sale without a visit adds the full 50');
select pg_temp.ok((select result from public.share_sale(:'t3', :A::uuid, 'order-3', now())) = 'self', 'buying through your own link earns nothing');
select pg_temp.ok((select ready_at > now() + interval '13 days' from public.ecosystem_point_events where idem_key = 'ss:' || :'c3' || ':order-1'), 'sale points wait 14 days after completion');
select pg_temp.ok(public.share_void('ss:' || :'c3' || ':order-2', 'Order refunded') = 'voided', 'a refund voids the pending sale');
select pg_temp.ok((select pending = 50 from public.share_campaign_totals(:'c3'::uuid)), 'voided points go back to the pool');

\echo '--- 6. release into the one balance'
update public.ecosystem_point_events set ready_at = now() - interval '1 minute' where client = 'share' and user_id = :A::uuid and status = 'pending';
select pg_temp.ok((select points = 2 + 2 + 48 from public.share_release() where user_id = :A::uuid), 'release approves what is ready');
select pg_temp.ok(pg_temp.bal(:A) = :a0 + 52, 'approved points are in the one balance');
select pg_temp.ok(public.share_void('sv:' || :'c1' || ':' || :B || ':' || date_trunc('week', now() at time zone 'Asia/Manila')::date::text, 'Review found a problem') = 'voided', 'staff can reverse an approved reward');
select pg_temp.ok(pg_temp.bal(:A) = :a0 + 50, 'a reversed reward leaves the balance, history stays');

\echo '--- 7. ending returns unused allowance for this month'
select pg_temp.ok(public.share_campaign_set(:S::uuid, :'c1'::uuid, 'end') = 'ended', 'sponsor ends a campaign');
select pg_temp.ok((select allocated = 0 + 10 + 500 from public.share_allowance(:S::uuid)), 'an ended campaign keeps only what it promised or gave');
select pg_temp.ok(public.share_campaign_set(:F::uuid, :'c3'::uuid, 'pause') = 'missing', 'only the sponsor can change it');

\echo '--- 8. who can do what'
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :A, 'role', 'authenticated')::text, true);
select pg_temp.ok(pg_temp.fails($$select * from public.share_visit('abcdefghij', auth.uid())$$), 'members cannot call share_visit');
select pg_temp.ok(pg_temp.fails($$select * from public.share_release()$$), 'members cannot release points');
select pg_temp.ok(pg_temp.fails($$insert into public.share_campaigns (sponsor_id, business_id, site, title, blurb, dest_url, visit_points, allocation, period) values (auth.uid(), '00000000-0000-0000-0000-0000000063b1', 'flameph', 'abcd', 'abcdefghijkl', 'https://www.flameph.org/', 1, 10, '2026-12')$$), 'members cannot write campaigns');
select pg_temp.ok(pg_temp.fails($$select count(*) from public.share_visits$$), 'members never see who visited');
select pg_temp.ok((select count(*) >= 1 from public.share_links), 'members see their own links');
select pg_temp.ok((select count(*) >= 1 from public.share_discover()), 'anyone can list live campaigns');
reset role;

\echo 'ALL 0063 TESTS PASSED'
rollback;
