\set ON_ERROR_STOP 1
-- 0061 database tests: points for FLAME PH activity. Run on a LOCAL copy built from migrations 0001-0061, never on the
-- live database. Everything runs in one transaction and is rolled back.
-- People: A and B are confirmed members, C is a third confirmed member, U has not confirmed their email.

begin;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000061a1', 'a61@x.test', now()),
 ('00000000-0000-0000-0000-0000000061a2', 'b61@x.test', now()),
 ('00000000-0000-0000-0000-0000000061a3', 'c61@x.test', now()),
 ('00000000-0000-0000-0000-0000000061a9', 'u61@x.test', null);
update public.settings set value = coalesce(value, '{}'::jsonb) || '{"points": true}'::jsonb where key = 'ecosystem';
insert into public.settings (key, value) select 'ecosystem', '{"points": true}'::jsonb where not exists (select 1 from public.settings where key = 'ecosystem');

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create or replace function pg_temp.pts(u text, t text default null) returns bigint language sql as $$
  select coalesce(sum(points), 0) from public.ecosystem_point_events where client = 'flameph' and user_id = u::uuid
    and status = 'counted' and (t is null or event_type = t) $$;
create or replace function pg_temp.post(u text, body text, media jsonb default '[]', sites text[] default '{}') returns uuid language sql as $$
  insert into public.feed_posts (author_id, category, body, media, share_sites) values (u::uuid, 'General', body, media, sites) returning id $$;
\set A '''00000000-0000-0000-0000-0000000061a1'''
\set B '''00000000-0000-0000-0000-0000000061a2'''
\set C '''00000000-0000-0000-0000-0000000061a3'''
\set U '''00000000-0000-0000-0000-0000000061a9'''

\echo '--- 1. posts, photos and stories'
select pg_temp.post(:A, 'Hello FLAME PH 1');
select pg_temp.ok(pg_temp.pts(:A) = 3, 'a post gives 3');
select pg_temp.post(:A, 'Hello FLAME PH 2', '[{"path":"00000000-0000-0000-0000-0000000061a1/post-1.jpg","type":"image"}]'::jsonb, array['negosyodepot']);
select pg_temp.ok(pg_temp.pts(:A) = 3 + 3 + 2 + 2, 'a photo post shown as a story gives 3 + 2 + 2');
select pg_temp.post(:A, 'Hello FLAME PH 3');
select pg_temp.post(:A, 'Hello FLAME PH 4');
select pg_temp.ok(pg_temp.pts(:A, 'post_created') = 9, 'only 3 posts a day count');
select pg_temp.ok((select count(*) = 1 from public.ecosystem_point_events where user_id = :A::uuid and event_type = 'post_created' and status = 'capped'), 'the 4th is kept as capped');
select pg_temp.post(:U, 'Hello from U');
select pg_temp.ok(pg_temp.pts(:U) = 0, 'no points without a confirmed email');

\echo '--- 2. reactions, comments, shares, with undo'
create temp table p1 as select id from public.feed_posts where author_id = :A::uuid and body = 'Hello FLAME PH 1';
insert into public.feed_reactions (post_id, user_id, kind) select id, :B::uuid, 'love' from p1;
select pg_temp.ok(pg_temp.pts(:B, 'reaction_given') = 1 and pg_temp.pts(:A, 'reaction_received') = 1, 'a love gives 1 each');
delete from public.feed_reactions where user_id = :B::uuid;
select pg_temp.ok(pg_temp.pts(:B, 'reaction_given') = 0 and pg_temp.pts(:A, 'reaction_received') = 0, 'unliking takes both back');
insert into public.feed_reactions (post_id, user_id, kind) select id, :B::uuid, 'like' from p1;
select pg_temp.ok(pg_temp.pts(:B, 'reaction_given') = 0, 'liking the same post again earns nothing');
insert into public.feed_reactions (post_id, user_id, kind) select id, :A::uuid, 'like' from p1;
select pg_temp.ok(not exists (select 1 from public.ecosystem_point_events where idem_key like 'react:%' and user_id = :A::uuid), 'no points for liking your own post');
insert into public.feed_reactions (post_id, user_id, kind) select id, :U::uuid, 'like' from p1;
select pg_temp.ok(pg_temp.pts(:A, 'reaction_received') = 0, 'an unconfirmed member''s like gives the author nothing');
insert into public.feed_comments (post_id, author_id, body) select id, :B::uuid, 'Nice' from p1;
select pg_temp.ok(pg_temp.pts(:B, 'comment_given') = 1, 'a comment gives 1');
update public.feed_comments set status = 'hidden' where author_id = :B::uuid;
select pg_temp.ok(pg_temp.pts(:B, 'comment_given') = 0, 'a hidden comment no longer counts');
insert into public.post_shares (post_id, user_id) select id, :C::uuid from p1;
select pg_temp.ok(pg_temp.pts(:C, 'post_shared') = 2 and pg_temp.pts(:A, 'reaction_received') = 1, 'a share gives 2, and 1 to the author');
select pg_temp.ok(pg_temp.fails($$insert into public.post_shares (post_id, user_id) select id, '00000000-0000-0000-0000-0000000061a3' from p1$$), 'a share counts once');

\echo '--- 3. daily limits: reactions given 5, received 10, social 60'
create temp table many as select pg_temp.post(:B, 'B post ' || g) as id from generate_series(1, 3) g;
insert into public.feed_posts (author_id, category, body) select :C::uuid, 'General', 'C post ' || g from generate_series(1, 7) g;
insert into public.feed_reactions (post_id, user_id) select id, :A::uuid from public.feed_posts where author_id in (:B::uuid, :C::uuid);
select pg_temp.ok(pg_temp.pts(:A, 'reaction_given') = 5, 'only 5 reactions given count a day');
-- 3 + 7 + 1 (above) reactions received in total for C and B; B got 3 and C 7, both within 10.
select pg_temp.ok(pg_temp.pts(:C, 'reaction_received') = 7, 'C got 7 from A');

\echo '--- 4. follows and friends'
insert into public.member_follows (follower_id, followee_id) values (:B::uuid, :A::uuid);
select pg_temp.ok(pg_temp.pts(:B, 'following') = 1 and pg_temp.pts(:A, 'follower_gained') = 1, 'a follow gives 1 each');
delete from public.member_follows where follower_id = :B::uuid;
select pg_temp.ok(pg_temp.pts(:B, 'following') = 0 and pg_temp.pts(:A, 'follower_gained') = 0, 'unfollowing takes both back');
insert into public.friendships (requester_id, addressee_id) values (:B::uuid, :C::uuid);
select pg_temp.ok(pg_temp.pts(:B, 'friend_added') = 0, 'a pending request gives nothing');
update public.friendships set status = 'accepted', responded_at = now() where requester_id = :B::uuid;
select pg_temp.ok(pg_temp.pts(:B, 'friend_added') = 2 and pg_temp.pts(:C, 'friend_added') = 2, 'an accepted friend gives 2 each');
delete from public.friendships where requester_id = :B::uuid;
select pg_temp.ok(pg_temp.pts(:B, 'friend_added') = 0 and pg_temp.pts(:C, 'friend_added') = 0, 'unfriending takes both back');

\echo '--- 5. profile, businesses, group buys, MarketplacePH store'
update public.profiles set full_name = 'Ana C', mobile = '09170000000', city = 'Quezon City', business_stage = 'grow' where id = :C::uuid;
select pg_temp.ok(pg_temp.pts(:C, 'member_profile_complete') = 0, 'no photo yet: not complete');
update public.profiles set avatar_path = '00000000-0000-0000-0000-0000000061a3/avatar-1.jpg' where id = :C::uuid;
update public.profiles set city = 'Makati' where id = :C::uuid;
select pg_temp.ok(pg_temp.pts(:C, 'member_profile_complete') = 20, 'a complete profile gives 20, once');
insert into public.member_milestones (user_id, key) values (:C::uuid, 'mph:store'), (:C::uuid, 'mph:listing');
select pg_temp.ok(pg_temp.pts(:C, 'mph_store_opened') = 35 and pg_temp.pts(:C, 'mph_first_product') = 5, 'store 35 + first product 5 on top of the 15-point milestones');
insert into public.deals (title, created_by) select 'Rice ' || g, :B::uuid from generate_series(1, 3) g;
select pg_temp.ok(pg_temp.pts(:B, 'group_buy_posted') = 20, 'group buys: 10 each, 2 in 7 days');

-- E is new today, so the 100-a-day limit doesn't get in the way.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000061a5', 'e61@x.test', now());
insert into public.businesses (owner_id, name, slug) select '00000000-0000-0000-0000-0000000061a5'::uuid, 'Biz ' || g, 'biz-61-' || g from generate_series(1, 4) g;
select pg_temp.ok(pg_temp.pts('00000000-0000-0000-0000-0000000061a5', 'business_listed') = 0, 'a draft business gives nothing');
select set_config('request.jwt.claims', '{"role":"service_role"}', true);  -- as the approval step does
update public.businesses set risk_level = 'low', publication_status = 'published' where owner_id = '00000000-0000-0000-0000-0000000061a5'::uuid;
select set_config('request.jwt.claims', '', true);
select pg_temp.ok(pg_temp.pts('00000000-0000-0000-0000-0000000061a5', 'business_listed') = 15 + 30 + 30, 'listed businesses: 15 for the first (milestone gives 15), 30 for the next two, none for a 4th');
delete from public.businesses where id::text = (select source_id from public.ecosystem_point_events where user_id = '00000000-0000-0000-0000-0000000061a5' and status = 'capped' limit 1);
select pg_temp.ok(pg_temp.pts('00000000-0000-0000-0000-0000000061a5', 'business_listed') = 75, 'deleting the uncounted 4th changes nothing');
delete from public.businesses where id::text = (select source_id from public.ecosystem_point_events where user_id = '00000000-0000-0000-0000-0000000061a5' and points = 30 limit 1);
select pg_temp.ok(pg_temp.pts('00000000-0000-0000-0000-0000000061a5', 'business_listed') = 45, 'deleting a counted business takes its 30 back');

\echo '--- 5b. social activity stops at 60 a day'
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000061a4', 'd61@x.test', now());
select public.ecosystem_point_award('flameph', 'soc:' || t || ':' || g, '00000000-0000-0000-0000-0000000061a4', t, 'x')
from unnest(array['friend_added', 'follower_gained', 'following', 'post_created', 'post_media', 'story_shared', 'reaction_given',
                  'comment_given', 'post_shared', 'reaction_received']) t, generate_series(1, 12) g;
select pg_temp.ok(pg_temp.pts('00000000-0000-0000-0000-0000000061a4') = 60, 'social points stop at 60');
select pg_temp.ok((select result from public.ecosystem_point_award('flameph', 'soc:grp:1', '00000000-0000-0000-0000-0000000061a4', 'group_buy_posted', 'x')) = 'added', 'a group buy still counts after the social limit');

\echo '--- 6. NegosyoDepot rules unchanged, and it cannot send FLAME PH types'
select pg_temp.ok((select result from public.ecosystem_point_event('negosyodepot', 'nd:pt:x:61', :B::uuid, 'post_created', 'x')) = 'invalid', 'a site cannot send FLAME PH types');
select pg_temp.ok((select result || points from public.ecosystem_point_event('negosyodepot', 'nd:pt:deal:61', :B::uuid, 'deal_confirmed', 'x')) = 'added20', 'NegosyoDepot deal still 20');

\echo '--- 7. members cannot write points or call the helpers'
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000061a2","role":"authenticated"}', true);
select pg_temp.ok(pg_temp.fails($$select public.flame_points('post:fake-key-1', '00000000-0000-0000-0000-0000000061a2', 'post_created', 'x')$$), 'members cannot call flame_points');
select pg_temp.ok(pg_temp.fails($$select public.flame_points_void('post:fake-key-1')$$), 'members cannot void');
select pg_temp.ok(pg_temp.fails($$insert into public.post_shares (post_id, user_id) select id, '00000000-0000-0000-0000-0000000061a1' from public.feed_posts limit 1$$), 'no share rows for someone else');
select pg_temp.ok((select count(*) = 0 from public.post_shares where user_id <> '00000000-0000-0000-0000-0000000061a2'), 'members read only their own shares');
select pg_temp.ok((select earned > 0 from public.member_points()), 'member_points() counts FLAME PH activity');
insert into public.feed_reactions (post_id, user_id, kind) select id, '00000000-0000-0000-0000-0000000061a2', 'like' from public.feed_posts where body = 'Hello FLAME PH 3';
insert into public.post_shares (post_id) select id from public.feed_posts where body = 'Hello FLAME PH 3';
select pg_temp.ok((select count(*) = 2 from public.ecosystem_point_events where user_id = '00000000-0000-0000-0000-0000000061a2'
                   and idem_key in (select k || id || ':00000000-0000-0000-0000-0000000061a2' from public.feed_posts, unnest(array['react:', 'share:']) k where body = 'Hello FLAME PH 3')),
                   'a member''s own like and share (as the member) earn through the triggers');
reset role;

\echo '--- 8. switch off: nothing earned'
update public.settings set value = value || '{"points": false}'::jsonb where key = 'ecosystem';
insert into public.member_follows (follower_id, followee_id) values (:C::uuid, :A::uuid);
select pg_temp.ok(pg_temp.pts(:C, 'following') = 0, 'switch off: no points');

\echo 'ALL 0061 TESTS PASSED'
rollback;
