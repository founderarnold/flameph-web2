\set ON_ERROR_STOP 1
-- 0059 database tests: NegosyoDepot points in the FLAME PH balance. Run on a LOCAL copy built from migrations 0001-0059,
-- never on the live database. Everything runs in one transaction and is rolled back.
-- People: A earns on NegosyoDepot, I invited A, B is another member.

begin;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000059a1', 'a59@x.test', now()),
 ('00000000-0000-0000-0000-0000000059a2', 'b59@x.test', now()),
 ('00000000-0000-0000-0000-0000000059a3', 'i59@x.test', now());
update public.profiles set referred_by = '00000000-0000-0000-0000-0000000059a3' where id = '00000000-0000-0000-0000-0000000059a1';

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create or replace function pg_temp.ev(k text, u text, t text, s text) returns text language sql as $$
  select result || ':' || points from public.ecosystem_point_event('negosyodepot', k, u::uuid, t, s) $$;
create or replace function pg_temp.bal(u text) returns bigint language sql as $$ select balance from public.member_points_raw(u::uuid) $$;

\echo '--- 1. an event adds its points once; the same key again adds nothing'
select pg_temp.ok(pg_temp.bal('00000000-0000-0000-0000-0000000059a1') = 0, 'A starts with 0');
select pg_temp.ok(pg_temp.ev('nd:pt:deal:rq:1:buyer', '00000000-0000-0000-0000-0000000059a1', 'deal_confirmed', 'rqa:1') = 'added:20', 'deal confirmed adds 20');
select pg_temp.ok(pg_temp.ev('nd:pt:deal:rq:1:buyer', '00000000-0000-0000-0000-0000000059a1', 'deal_confirmed', 'rqa:1') = 'duplicate:20', 'the same key again is a duplicate');
select pg_temp.ok((select count(*) = 1 from public.ecosystem_point_events where user_id = '00000000-0000-0000-0000-0000000059a1'), 'one row');
select pg_temp.ok(pg_temp.ev('nd:pt:x:abcdef', '00000000-0000-0000-0000-0000000059a1', 'made_up', 'x') = 'invalid:0', 'unknown event refused');
select pg_temp.ok(pg_temp.ev('nd:pt:ref:abcdef', '00000000-0000-0000-0000-0000000059a1', 'referral_first_listing', 'x') = 'invalid:0', 'sites cannot send the invite bonus');

\echo '--- 2. first listing: 30 once, and 50 to the member who invited them'
select pg_temp.ok(pg_temp.ev('nd:pt:first_listing:L1', '00000000-0000-0000-0000-0000000059a1', 'first_listing_approved', 'L1') = 'added:30', 'first listing adds 30');
select pg_temp.ok(pg_temp.ev('nd:pt:first_listing:L2', '00000000-0000-0000-0000-0000000059a1', 'first_listing_approved', 'L2') = 'capped:0', 'a second first listing is capped');
select pg_temp.ok((select points = 50 and status = 'counted' from public.ecosystem_point_events where idem_key = 'invite:00000000-0000-0000-0000-0000000059a1'
                   and user_id = '00000000-0000-0000-0000-0000000059a3'), 'the inviter gets 50 once');

\echo '--- 3. member_points counts site events; members still read only their own'
select pg_temp.ok((select x.points from public.ecosystem_point_events x where x.idem_key = 'nd:pt:first_listing:L1') = 30, 'row kept');
select pg_temp.ok(pg_temp.bal('00000000-0000-0000-0000-0000000059a1') = 50, 'A''s balance is 20 + 30 from NegosyoDepot');
select pg_temp.ok(pg_temp.bal('00000000-0000-0000-0000-0000000059a3') = 100, 'I has 50 for inviting A (0003) + 50 invite bonus');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000059a1","role":"authenticated"}', true);
select pg_temp.ok((select earned = 50 from public.member_points()), 'member_points() includes them for A');
select pg_temp.ok((select count(*) = 2 from public.ecosystem_point_events where status = 'counted'), 'A reads own events only');
select pg_temp.ok(pg_temp.fails($$select * from public.member_points_raw('00000000-0000-0000-0000-0000000059a2')$$), 'members cannot call the raw balance');
select pg_temp.ok(pg_temp.fails($$select * from public.ecosystem_point_event('negosyodepot', 'nd:pt:self:abcdef', '00000000-0000-0000-0000-0000000059a1', 'deal_confirmed', 'x')$$), 'members cannot add events');
select pg_temp.ok(pg_temp.fails($$insert into public.ecosystem_point_events (client, idem_key, user_id, event_type, source_id, points)
  values ('negosyodepot', 'nd:pt:self:abcdef', '00000000-0000-0000-0000-0000000059a1', 'deal_confirmed', 'x', 20)$$), 'members cannot insert rows');
select pg_temp.ok(pg_temp.fails($$update public.ecosystem_point_events set points = 100$$) or (select count(*) = 0 from public.ecosystem_point_events where points = 100), 'members cannot change points');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000059a2","role":"authenticated"}', true);
select pg_temp.ok((select count(*) = 0 from public.ecosystem_point_events), 'B sees none of A''s events');
select pg_temp.ok((select count(*) = 0 from public.member_points('00000000-0000-0000-0000-0000000059a1')), 'B cannot read A''s balance');
reset role;

\echo '--- 4. void: points drop out; a voided first listing takes the invite bonus with it'
select pg_temp.ok(public.ecosystem_point_void('negosyodepot', 'nd:pt:deal:rq:1:buyer') = 'voided', 'void');
select pg_temp.ok(public.ecosystem_point_void('negosyodepot', 'nd:pt:deal:rq:1:buyer') = 'already', 'void twice');
select pg_temp.ok(public.ecosystem_point_void('negosyodepot', 'nd:pt:nothing:here') = 'missing', 'void unknown');
select pg_temp.ok(pg_temp.ev('nd:pt:deal:rq:1:buyer', '00000000-0000-0000-0000-0000000059a1', 'deal_confirmed', 'rqa:1') = 'voided:0', 'a voided key never counts again');
select pg_temp.ok(public.ecosystem_point_void('negosyodepot', 'nd:pt:first_listing:L1') = 'voided', 'void the first listing');
select pg_temp.ok((select status = 'voided' from public.ecosystem_point_events where idem_key = 'invite:00000000-0000-0000-0000-0000000059a1'), 'invite bonus voided too');
select pg_temp.ok(pg_temp.bal('00000000-0000-0000-0000-0000000059a1') = 0 and pg_temp.bal('00000000-0000-0000-0000-0000000059a3') = 50, 'balances drop back automatically');

\echo '--- 5. caps: quick answers 10 a month; 100 points a day'
select pg_temp.ev('nd:pt:fast:sr:' || g, '00000000-0000-0000-0000-0000000059a2', 'quote_answered_fast', 'sr:' || g) from generate_series(1, 11) g;
select pg_temp.ok((select count(*) = 10 from public.ecosystem_point_events where user_id = '00000000-0000-0000-0000-0000000059a2' and event_type = 'quote_answered_fast' and status = 'counted'), '10 quick answers count');
select pg_temp.ok((select count(*) = 1 from public.ecosystem_point_events where user_id = '00000000-0000-0000-0000-0000000059a2' and status = 'capped'), 'the 11th is capped');
select pg_temp.ev('nd:pt:deal:do:' || g, '00000000-0000-0000-0000-0000000059a2', 'deal_confirmed', 'do:' || g) from generate_series(1, 4) g;
select pg_temp.ok((select sum(points) = 90 from public.ecosystem_point_events where user_id = '00000000-0000-0000-0000-0000000059a2' and status = 'counted'), 'no more than 100 a day (50 + 20 + 20; the next 20 would pass 100)');

\echo '--- 6. log purposes and switch'
select public.ecosystem_log('negosyodepot', '00000000-0000-0000-0000-0000000059a1', 'point_event', array['event'], 'ok', 'added nd:pt:x');
select public.ecosystem_log('negosyodepot', '00000000-0000-0000-0000-0000000059a1', 'points_check', array['balance'], 'ok', null);
select pg_temp.ok((select count(*) = 2 from public.ecosystem_access_log where user_id = '00000000-0000-0000-0000-0000000059a1' and purpose in ('point_event', 'points_check')), 'log purposes allowed');
select pg_temp.ok(coalesce((select (value ->> 'points')::boolean from public.settings where key = 'ecosystem'), true), 'points switch is on');
rollback;
\echo 'ALL 0059 TESTS PASSED'
