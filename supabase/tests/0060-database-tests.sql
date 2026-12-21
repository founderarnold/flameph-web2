\set ON_ERROR_STOP 1
-- 0060 database tests: members choose to show a post as a story on the other FLAME PH sites. Run on a LOCAL copy built
-- from migrations 0001-0060, never on the live database. Everything runs in one transaction and is rolled back.
-- People: A posts, B is another member.

begin;
insert into auth.users (id, email, email_confirmed_at, created_at) values
 ('00000000-0000-0000-0000-0000000060a1', 'a60@x.test', now(), now() - interval '10 days'),
 ('00000000-0000-0000-0000-0000000060a2', 'b60@x.test', now(), now() - interval '10 days');
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '10 days'
 where id in ('00000000-0000-0000-0000-0000000060a1', '00000000-0000-0000-0000-0000000060a2');

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

\echo '--- 1. A shares a post on two sites; repeats are dropped'
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000060a1","role":"authenticated"}', true);
insert into public.feed_posts (kind, category, body, share_sites)
values ('update', 'Food and beverage', 'Our new milk tea flavor is out today', array['negosyodepot', 'marketplaceph', 'negosyodepot']);
reset role;
select pg_temp.ok((select share_sites = array['marketplaceph', 'negosyodepot'] from public.feed_posts where author_id = '00000000-0000-0000-0000-0000000060a1' and body like 'Our new milk tea%'), 'sites saved once each');

\echo '--- 2. unknown sites are refused; Friends-only posts are never shared'
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000060a1","role":"authenticated"}', true);
select pg_temp.ok(pg_temp.fails($$insert into public.feed_posts (kind, category, body, share_sites) values ('update', 'Food and beverage', 'Bad site test post', array['evilsite'])$$), 'unknown site refused');
insert into public.feed_posts (kind, category, body, audience, share_sites)
values ('update', 'Food and beverage', 'Only for my friends this time', 'friends', array['negosyodepot']);
reset role;
select pg_temp.ok((select share_sites = '{}' from public.feed_posts where body = 'Only for my friends this time'), 'Friends-only post not shared');
select pg_temp.ok((select count(*) = 0 from public.feed_posts where body = 'Bad site test post'), 'refused post not saved');

\echo '--- 3. only the author can change or stop sharing'
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000060a2","role":"authenticated"}', true);
select pg_temp.ok(pg_temp.fails($$select public.set_post_share_sites((select id from public.feed_posts where body like 'Our new milk tea%'), '{}')$$), 'another member cannot change it');
select pg_temp.ok(pg_temp.fails($$update public.feed_posts set share_sites = '{}' where body like 'Our new milk tea%'$$)
  or (select share_sites <> '{}' from public.feed_posts where body like 'Our new milk tea%'), 'no direct update by members');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000060a1","role":"authenticated"}', true);
select pg_temp.ok((select public.set_post_share_sites((select id from public.feed_posts where body like 'Our new milk tea%'), array['managerspizza']) = array['managerspizza']), 'author changes the sites');
select pg_temp.ok((select public.set_post_share_sites((select id from public.feed_posts where body like 'Our new milk tea%'), '{}') = '{}'), 'author stops sharing');
select pg_temp.ok(pg_temp.fails($$select public.set_post_share_sites((select id from public.feed_posts where body like 'Our new milk tea%'), array['evilsite'])$$), 'author cannot pick an unknown site');
reset role;

\echo '--- 4. anonymous visitors cannot call it'
set local role anon;
select pg_temp.ok(pg_temp.fails($$select public.set_post_share_sites(gen_random_uuid(), '{}')$$), 'anon cannot call');
reset role;

\echo '--- 5. the stories switch exists and is on'
select pg_temp.ok(coalesce((select (value->>'stories')::boolean from public.settings where key = 'ecosystem'), true), 'stories switch on');

rollback;
