\set ON_ERROR_STOP 1
-- Community Reach Phase 3 (0055) database tests. Run on a LOCAL copy built from migrations 0001-0055, never on the
-- live database. Every line that expects a refusal stops the run if the refusal does not come.

insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1', 'm@x.test', now()), ('00000000-0000-0000-0000-0000000000d1', 'a@x.test', now()) on conflict (id) do nothing;
insert into public.roles (user_id, role) select '00000000-0000-0000-0000-0000000000d1', 'admin'
 where not exists (select 1 from public.roles where user_id = '00000000-0000-0000-0000-0000000000d1' and role = 'admin');
delete from public.roles where user_id = '00000000-0000-0000-0000-0000000000a1';

create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when who in ('anon', 'service') then '' else who end, false);
  execute case who when 'anon' then 'set role anon' when 'service' then 'set role service_role' else 'set role authenticated' end;
end $$;
create or replace function pg_temp.refused(stmt text, expected text, what text) returns void language plpgsql as $$
begin
  begin execute stmt; exception
    when insufficient_privilege then if expected = '!privilege' then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: %', what, sqlerrm;
    when others then if sqlerrm = expected then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: % (wanted %)', what, sqlerrm, expected;
  end;
  raise exception 'NOT REFUSED: %', what;
end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;

create temp table t (k text primary key, v uuid);
grant all on t to authenticated, service_role, anon;
insert into t select 'shown', id from public.social_communities where url = 'https://www.facebook.com/groups/kafame';
insert into t select 'hidden', id from public.social_communities where url = 'https://www.facebook.com/groups/pizzamanagersph';
update public.social_communities set status = 'active', public_ok = true where id = (select v from t where k = 'shown');
update public.social_communities set status = 'active', public_ok = false where id = (select v from t where k = 'hidden');

\echo '--- 1. visitors and members cannot count or read'
select pg_temp.act('anon');
select pg_temp.refused($$select public.community_click_record((select v from t where k='shown'), 'home', 'join', repeat('a', 64))$$, '!privilege', 'visitor counts directly');
select pg_temp.refused($$select * from public.social_community_clicks_daily$$, '!privilege', 'visitor reads table');
select pg_temp.refused($$select * from public.community_click_report(7)$$, '!privilege', 'visitor reads report');
select pg_temp.act('00000000-0000-0000-0000-0000000000a1');
select pg_temp.refused($$select public.community_click_record((select v from t where k='shown'), 'home', 'join', repeat('a', 64))$$, '!privilege', 'member counts directly');
select pg_temp.refused($$select * from public.social_community_clicks_daily$$, '!privilege', 'member reads table');
select pg_temp.refused($$select * from public.community_click_report(7)$$, 'not_allowed', 'member reads report');

\echo '--- 2. the server counts once per person, button, page and day; only shown communities; bad input refused'
select pg_temp.act('service');
select pg_temp.ok(public.community_click_record((select v from t where k='shown'), 'home', 'join', repeat('a', 64)), 'first join counts');
select pg_temp.ok(not public.community_click_record((select v from t where k='shown'), 'home', 'join', repeat('a', 64)), 'same code again does not count');
select pg_temp.ok(public.community_click_record((select v from t where k='shown'), 'home', 'copy', repeat('b', 64)), 'copy counts');
select pg_temp.ok(public.community_click_record((select v from t where k='shown'), 'impact', 'join', repeat('c', 64)), 'impact join counts');
select pg_temp.ok(not public.community_click_record((select v from t where k='hidden'), 'home', 'join', repeat('d', 64)), 'not shown on website: not counted');
select pg_temp.ok(not public.community_click_record(gen_random_uuid(), 'home', 'join', repeat('e', 64)), 'unknown community: not counted');
select pg_temp.refused($$select public.community_click_record((select v from t where k='shown'), 'elsewhere', 'join', repeat('f', 64))$$, 'bad_input', 'unknown page');
select pg_temp.refused($$select public.community_click_record((select v from t where k='shown'), 'home', 'like', repeat('f', 64))$$, 'bad_input', 'unknown button');
select pg_temp.refused($$select public.community_click_record((select v from t where k='shown'), 'home', 'join', 'short')$$, 'bad_input', 'short code');
reset role;
select pg_temp.ok((select joins = 1 and copies = 1 from public.social_community_clicks_daily where community_id = (select v from t where k='shown') and place = 'home'), 'home row: 1 join, 1 copy');
select pg_temp.ok((select count(*) = 2 from public.social_community_clicks_daily), 'two rows only (home, impact)');
select pg_temp.ok((select count(*) = 3 from public.ad_metric_seen where fingerprint in (repeat('a', 64), repeat('b', 64), repeat('c', 64))), '3 guard codes kept, none for refused ones (purged after 2 days by ad_metric_purge)');

\echo '--- 3. admin report'
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((select joins = 2 and copies = 1 and home = 2 and impact = 1 from public.community_click_report(7) where community_id = (select v from t where k='shown')), 'report totals');
select pg_temp.ok((select count(*) = 1 from public.community_click_report(30)), 'one community in the report');
select pg_temp.refused($$select * from public.community_click_report(0)$$, 'bad_input', 'zero days');
reset role;
update public.social_community_clicks_daily set day = day - 10;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((select count(*) = 0 from public.community_click_report(7)), 'older than 7 days: not in the 7-day report');
select pg_temp.ok((select count(*) = 1 from public.community_click_report(30)), 'still in the 30-day report');
reset role;

\echo 'ALL 0055 TESTS PASSED'
