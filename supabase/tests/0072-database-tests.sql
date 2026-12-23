\set ON_ERROR_STOP 1
-- 0072 database tests: reacting to and replying to a story from another FLAME PH site, without leaving it.
-- Run on a LOCAL copy built from migrations 0001-0072, never on the live database. One transaction, rolled back.
-- People: A posts stories, B reacts and replies from MarketplacePH, C has blocked A, D is a stranger who reads.

begin;
insert into auth.users (id, email, email_confirmed_at, created_at)
select ('00000000-0000-0000-0000-0000000072' || x)::uuid, x || '72@x.test', now(), now() - interval '30 days'
from unnest(array['a1', 'a2', 'a3', 'a4']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-0000000072a%';

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create or replace function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return 'no error'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000072' || u)::uuid $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000072' || u, 'role', 'authenticated')::text, true); $$;

-- A's posts: one shared to MarketplacePH, one only on flameph.org, one shared but 4 days old.
insert into public.feed_posts (id, author_id, category, body, share_sites) values
 ('00000000-0000-0000-0000-00000000f721', pg_temp.uid('a1'), 'Food and beverage', 'Bagong flavor ng milk tea namin', array['marketplaceph']),
 ('00000000-0000-0000-0000-00000000f722', pg_temp.uid('a1'), 'Food and beverage', 'Only on FLAME PH today', '{}');
insert into public.feed_posts (id, author_id, category, body, share_sites, created_at) values
 ('00000000-0000-0000-0000-00000000f723', pg_temp.uid('a1'), 'Food and beverage', 'An older story post here', array['marketplaceph'], now() - interval '4 days');
insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('a3'), pg_temp.uid('a1'));

\echo '--- 1. Browsers cannot run it at all, signed in or not'
set local role anon;
select pg_temp.ok(pg_temp.fails($$select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'react', 'love')$$), 'a visitor cannot run it');
reset role;
set local role authenticated;
select pg_temp.as_user('a2');
select pg_temp.ok(pg_temp.fails($$select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'react', 'love')$$), 'a signed-in member cannot run it from the browser');
select pg_temp.as_user('a4');
select pg_temp.ok(pg_temp.fails($$select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'reply', 'pretending to be B')$$), 'a member cannot send as somebody else');
reset role;
select pg_temp.ok(not has_function_privilege('anon', 'public.site_story_action(text,uuid,uuid,text,text)', 'execute'), 'anon: no execute');
select pg_temp.ok(not has_function_privilege('authenticated', 'public.site_story_action(text,uuid,uuid,text,text)', 'execute'), 'authenticated: no execute');
select pg_temp.ok(has_function_privilege('service_role', 'public.site_story_action(text,uuid,uuid,text,text)', 'execute'), 'only the flameph.org server can');

\echo '--- 2. The flameph.org server, for B: react, change, take back'
set local role service_role;
select pg_temp.ok(public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'react', 'love') = 'reacted', 'B loves the story');
select pg_temp.ok(public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'react', 'helpful') = 'reacted', 'B changes to Helpful');
reset role;
select pg_temp.ok((select kind from public.feed_reactions where post_id = '00000000-0000-0000-0000-00000000f721' and user_id = pg_temp.uid('a2')) = 'helpful', 'one reaction row, B''s own, Helpful');
select pg_temp.ok((select count(*) from public.feed_reactions where post_id = '00000000-0000-0000-0000-00000000f721') = 1, 'no extra rows');
select pg_temp.ok(coalesce(current_setting('request.jwt.claim.sub', true), '') = '', 'the member is not left set after the call');
set local role service_role;
select pg_temp.ok(public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'unreact', null) = 'removed', 'B takes it back');
select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'react', 'like');
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'react', 'angry')$$) like '%bad_action%', 'only Like, Love, Helpful');

\echo '--- 3. Only posts the author shared to THAT site, still a story'
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f722', 'react', 'like')$$) like '%not_found%', 'a post not shared to MarketplacePH');
select pg_temp.ok(pg_temp.err($$select public.site_story_action('negosyodepot', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'react', 'like')$$) like '%not_found%', 'shared to MarketplacePH, not NegosyoDepot');
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f723', 'react', 'like')$$) like '%not_found%', 'older than 3 days');
select pg_temp.ok(pg_temp.err($$select public.site_story_action('evilsite', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'react', 'like')$$) like '%unknown_site%', 'unknown site');
reset role;
update public.feed_posts set status = 'hidden' where id = '00000000-0000-0000-0000-00000000f721';
set local role service_role;
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'react', 'love')$$) like '%not_found%', 'a hidden post');
reset role;
update public.feed_posts set status = 'published' where id = '00000000-0000-0000-0000-00000000f721';

\echo '--- 4. Reply: a FLAME PH chat from B to A, with every chat rule'
set local role service_role;
select set_config('t.c', public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'reply', 'Interested! How much?'), true);
reset role;
select pg_temp.ok((select sender_id from public.direct_messages where conversation_id = current_setting('t.c')::uuid) = pg_temp.uid('a2'), 'the message is from B');
select pg_temp.ok((select count(*) from public.conversations where id = current_setting('t.c')::uuid and pg_temp.uid('a1') in (member_a, member_b) and pg_temp.uid('a2') in (member_a, member_b)) = 1, 'in the chat between A and B');
set local role service_role;
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a1'), '00000000-0000-0000-0000-00000000f721', 'reply', 'me')$$) like '%not_found%', 'no reply to your own story');
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a3'), '00000000-0000-0000-0000-00000000f721', 'reply', 'hello')$$) like '%blocked%', 'blocked: no reply');
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a3'), '00000000-0000-0000-0000-00000000f721', 'react', 'like')$$) like '%blocked%', 'blocked: no reaction');
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'reply', '   ')$$) like '%empty%', 'an empty reply');
reset role;
-- The chat rate limit from 0068 still applies (30 in 10 minutes).
do $$ begin
  for n in 1..29 loop
    perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000072a2', 'role', 'authenticated')::text, true);
    insert into public.direct_messages (conversation_id, body) values (current_setting('t.c')::uuid, 'quick note ' || n);
  end loop;
  perform set_config('request.jwt.claims', '', true);
end $$;
set local role service_role;
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a2'), '00000000-0000-0000-0000-00000000f721', 'reply', 'one more')$$) like '%message_rate_limit%', 'the 30-in-10-minutes limit still holds');
reset role;
update public.profiles set status = 'suspended' where id = pg_temp.uid('a4');
set local role service_role;
select pg_temp.ok(pg_temp.err($$select public.site_story_action('marketplaceph', pg_temp.uid('a4'), '00000000-0000-0000-0000-00000000f721', 'react', 'like')$$) like '%not_active%', 'a suspended member cannot');
reset role;

\echo '--- 5. Only the right people read the rows it made'
set local role authenticated;
select pg_temp.as_user('a4');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.c')::uuid) = 0, 'a stranger reads none of the chat');
select pg_temp.ok((select count(*) from public.conversations where id = current_setting('t.c')::uuid) = 0, 'a stranger does not see the chat');
select pg_temp.as_user('a1');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.c')::uuid and body like 'Interested!%') = 1, 'A reads the reply');
select pg_temp.as_user('a2');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.c')::uuid and body like 'Interested!%') = 1, 'B reads their own reply');
reset role;
select pg_temp.ok(not has_table_privilege('anon', 'public.direct_messages', 'select'), 'visitors read no messages');
select pg_temp.ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.feed_reactions'::regclass, 'public.direct_messages'::regclass, 'public.conversations'::regclass)), 'row level security still on');
select pg_temp.ok(pg_get_constraintdef((select oid from pg_constraint where conname = 'ecosystem_access_log_purpose_check')) like '%story_action%', 'audit log accepts story_action');

rollback;
