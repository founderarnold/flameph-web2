-- 0061: reward points for everyday FLAME PH activity, and the points that unlock Plus extras (owner request and
-- approval, 21 Dec 2026).
--
-- Why: the owner wants members rewarded for building their profile and network and for posting, reacting and sharing,
-- so they reach the points that unlock the Plus extras of the free tools (calculators 100, mini website 300, POS 750,
-- by points earned in total; the basic tools stay free for everyone). The amounts below are the ones the owner approved.
--
-- Same single points balance as 0059: every point is one row in ecosystem_point_events (client 'flameph'), which
-- member_points() already counts. Rows are written by triggers on the member's own actions, so nothing new is trusted
-- from the browser. Undoing an action (unlike, unfollow, unfriend, deleting or hiding a post or comment) voids the row,
-- and its points drop out of the balance. Each action has a fixed key, so doing it again never earns twice.
--
-- Additive only. No row is deleted and no existing value is changed.
--   1. ecosystem_point_events: client 'flameph' and the new event types.
--   2. ecosystem_point_award(): 0059's rules unchanged for NegosyoDepot, plus the new amounts and limits:
--        member_profile_complete 20 once (name, mobile, city, business stage and photo all filled in)
--        business_listed 30 per business in the directory, up to 3 (the first gives 15 here, because the existing
--          "Published in the FLAME PH directory" milestone already gives 15)
--        mph_store_opened 35 and mph_first_product 5, once each (on top of the existing 15-point MarketplacePH store
--          milestones, so opening a storefront gives 50 and the first product 20 in all)
--        friend_added 2 (5 a day), follower_gained 1 (10 a day), following 1 (5 a day)
--        post_created 3 (3 a day), post_media 2 more with a photo or video (3 a day), story_shared 2 (3 a day)
--        group_buy_posted 10 (2 in 7 days)
--        reaction_given 1 (5 a day), comment_given 1 (5 a day), post_shared 2 (5 a day)
--        reaction_received 1 for each like, love or share a member's post gets from someone else (10 a day)
--      Social activity (friends, follows, posts, stories, reactions, comments, shares) stops at 60 points a day.
--      All FLAME PH activity together stops at 100 a day and 400 a month, as for NegosyoDepot (Philippine time).
--   3. flame_points() / flame_points_void(): what the triggers call. Only active members with a confirmed email earn,
--      and only a confirmed member's like, follow or share earns the other member points. A failure is logged as a
--      warning and never stops the member's action. The "points" switch turns it off.
--   4. post_shares: one row when a member shares a post (from the Share button). Members add their own rows only, for
--      posts they can see.
--   5. Triggers on feed_posts, feed_reactions, feed_comments, post_shares, member_follows, friendships, profiles,
--      businesses, deals (group buys) and member_milestones (MarketplacePH store).
--
-- Undo: supabase/rollback/0061_points_for_activity_undo.sql. Tests (local copy only): supabase/tests/0061-database-tests.sql.

begin;

-- 1. The new site and event types.
alter table public.ecosystem_point_events drop constraint if exists ecosystem_point_events_client_check;
alter table public.ecosystem_point_events add constraint ecosystem_point_events_client_check
  check (client in ('negosyodepot', 'flameph'));
alter table public.ecosystem_point_events drop constraint if exists ecosystem_point_events_event_type_check;
alter table public.ecosystem_point_events add constraint ecosystem_point_events_event_type_check
  check (event_type in ('first_listing_approved', 'profile_complete', 'quote_answered_fast', 'deal_confirmed', 'deal_review',
                        'referral_first_listing',
                        'member_profile_complete', 'business_listed', 'mph_store_opened', 'mph_first_product',
                        'friend_added', 'follower_gained', 'following', 'post_created', 'post_media', 'story_shared',
                        'group_buy_posted', 'reaction_given', 'comment_given', 'post_shared', 'reaction_received'));
create index if not exists ecosystem_point_events_type on public.ecosystem_point_events (user_id, client, event_type, created_at desc);

-- 2. Points and limits. Same answers as 0059 for NegosyoDepot's types.
create or replace function public.ecosystem_point_award(p_client text, p_key text, p_user uuid, p_type text, p_source text)
returns table (result text, points int)
language plpgsql security definer set search_path = public as $$
declare
  w int := case p_type when 'first_listing_approved' then 30 when 'profile_complete' then 15 when 'quote_answered_fast' then 5
                       when 'deal_confirmed' then 20 when 'deal_review' then 10 when 'referral_first_listing' then 50
                       when 'member_profile_complete' then 20 when 'business_listed' then 30
                       when 'mph_store_opened' then 35 when 'mph_first_product' then 5
                       when 'friend_added' then 2 when 'follower_gained' then 1 when 'following' then 1
                       when 'post_created' then 3 when 'post_media' then 2 when 'story_shared' then 2
                       when 'group_buy_posted' then 10 when 'reaction_given' then 1 when 'comment_given' then 1
                       when 'post_shared' then 2 when 'reaction_received' then 1 end;
  -- How many of this type count, and over what time: once, total, day, week (7 days) or month.
  lim int := case p_type when 'quote_answered_fast' then 10 when 'business_listed' then 3
                         when 'friend_added' then 5 when 'follower_gained' then 10 when 'following' then 5
                         when 'post_created' then 3 when 'post_media' then 3 when 'story_shared' then 3
                         when 'group_buy_posted' then 2 when 'reaction_given' then 5 when 'comment_given' then 5
                         when 'post_shared' then 5 when 'reaction_received' then 10 else 1 end;
  per text := case when p_type in ('first_listing_approved', 'profile_complete', 'member_profile_complete', 'mph_store_opened',
                                   'mph_first_product', 'business_listed') then 'total'
                   when p_type in ('quote_answered_fast') then 'month'
                   when p_type in ('group_buy_posted') then 'week'
                   when p_type in ('deal_confirmed', 'deal_review', 'referral_first_listing') then 'none'
                   else 'day' end;
  social boolean := p_type in ('friend_added', 'follower_gained', 'following', 'post_created', 'post_media', 'story_shared',
                               'reaction_given', 'comment_given', 'post_shared', 'reaction_received');
  d0 timestamptz := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  m0 timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  since timestamptz;
  prev public.ecosystem_point_events;
  st text := 'counted';
begin
  if w is null or p_user is null then return query select 'invalid'::text, 0; return; end if;
  -- One member at a time, so two calls can't both pass a cap.
  perform pg_advisory_xact_lock(hashtextextended('ecosystem-points:' || p_user::text, 0));
  select * into prev from public.ecosystem_point_events e where e.client = p_client and e.idem_key = p_key;
  if found then
    return query select (case when prev.status = 'voided' then 'voided' else 'duplicate' end)::text, (case when prev.status = 'counted' then prev.points else 0 end);
    return;
  end if;
  -- The first business in the directory: the existing milestone already gave 15 of its 30.
  if p_type = 'business_listed' and not exists (select 1 from public.ecosystem_point_events e where e.user_id = p_user
       and e.client = p_client and e.event_type = 'business_listed' and e.status = 'counted') then
    w := 15;
  end if;
  since := case per when 'day' then d0 when 'month' then m0 when 'week' then now() - interval '7 days' when 'total' then '-infinity'::timestamptz end;
  if since is not null and (select count(*) from public.ecosystem_point_events e where e.user_id = p_user and e.client = p_client
       and e.event_type = p_type and e.status = 'counted' and e.created_at >= since) >= lim then
    st := 'capped';
  elsif social and (select coalesce(sum(e.points), 0) from public.ecosystem_point_events e where e.user_id = p_user
       and e.client = p_client and e.status = 'counted' and e.created_at >= d0
       and e.event_type in ('friend_added', 'follower_gained', 'following', 'post_created', 'post_media', 'story_shared',
                            'reaction_given', 'comment_given', 'post_shared', 'reaction_received')) + w > 60 then
    st := 'capped';
  elsif (select coalesce(sum(e.points), 0) from public.ecosystem_point_events e where e.user_id = p_user and e.client = p_client
       and e.status = 'counted' and e.created_at >= d0) + w > 100 then
    st := 'capped';
  elsif (select coalesce(sum(e.points), 0) from public.ecosystem_point_events e where e.user_id = p_user and e.client = p_client
       and e.status = 'counted' and e.created_at >= m0) + w > 400 then
    st := 'capped';
  end if;
  insert into public.ecosystem_point_events (client, idem_key, user_id, event_type, source_id, points, status)
  values (p_client, p_key, p_user, p_type, p_source, case when st = 'counted' then w else 0 end, st);
  return query select (case when st = 'counted' then 'added' else 'capped' end)::text, (case when st = 'counted' then w else 0 end);
end; $$;
revoke all on function public.ecosystem_point_award(text, text, uuid, text, text) from public, anon, authenticated;

-- NegosyoDepot can't send FLAME PH's own event types.
create or replace function public.ecosystem_point_event(p_client text, p_key text, p_user uuid, p_type text, p_source text)
returns table (result text, points int)
language plpgsql security definer set search_path = public as $$
declare
  r record;
  inviter uuid;
begin
  -- The invite bonus is FLAME PH's to give, and so are FLAME PH's own activity points: a site can't send them.
  if p_type not in ('first_listing_approved', 'profile_complete', 'quote_answered_fast', 'deal_confirmed', 'deal_review') then
    return query select 'invalid'::text, 0; return;
  end if;
  select * into r from public.ecosystem_point_award(p_client, p_key, p_user, p_type, p_source);
  if p_type = 'first_listing_approved' and r.result = 'added' then
    select p.referred_by into inviter from public.profiles p join auth.users u on u.id = p.id
    where p.id = p_user and u.email_confirmed_at is not null;
    if inviter is not null and inviter <> p_user and exists (select 1 from public.profiles x where x.id = inviter and x.status = 'active') then
      perform public.ecosystem_point_award(p_client, 'invite:' || p_user::text, inviter, 'referral_first_listing', p_user::text);
    end if;
  end if;
  return query select r.result, r.points;
end; $$;
revoke all on function public.ecosystem_point_event(text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.ecosystem_point_event(text, text, uuid, text, text) to service_role;

-- 3. What the triggers call.
create or replace function public.flame_points(p_key text, p_user uuid, p_type text, p_source text, p_other uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = p_other or not coalesce(public.ecosystem_switch('points'), false) then return; end if;
  if not exists (select 1 from auth.users u join public.profiles p on p.id = u.id
                 where u.id = p_user and u.email_confirmed_at is not null and p.status = 'active') then return; end if;
  if p_other is not null and not exists (select 1 from auth.users u where u.id = p_other and u.email_confirmed_at is not null) then return; end if;
  perform public.ecosystem_point_award('flameph', p_key, p_user, p_type, left(p_source, 100));
exception when others then
  raise warning 'flame_points % %: %', p_type, p_key, sqlerrm;  -- never stop the member's own action
end $$;

create or replace function public.flame_points_void(p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.ecosystem_point_events set status = 'voided', voided_at = now()
  where client = 'flameph' and idem_key = p_key and status <> 'voided';
exception when others then
  raise warning 'flame_points_void %: %', p_key, sqlerrm;
end $$;
revoke all on function public.flame_points(text, uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function public.flame_points_void(text) from public, anon, authenticated;

-- 4. Shares from the Share button: one per member and post.
create table if not exists public.post_shares (
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.post_shares enable row level security;
revoke all on public.post_shares from anon, authenticated;
grant select, insert on public.post_shares to authenticated;
drop policy if exists post_shares_own_read on public.post_shares;
create policy post_shares_own_read on public.post_shares for select using (user_id = auth.uid() or public.is_admin());
-- A member records only their own share, of a post they can see (feed_posts' own rules decide that).
drop policy if exists post_shares_own_add on public.post_shares;
create policy post_shares_own_add on public.post_shares for insert
  with check (user_id = auth.uid() and exists (select 1 from public.feed_posts f where f.id = post_id and f.status = 'published'));

-- 5. Triggers.
-- Posts: 3 for posting, 2 more with a photo or video, 2 for showing it as a story on the other sites.
create or replace function public.points_feed_posts() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text;
begin
  if tg_op = 'DELETE' or new.status <> 'published' then
    foreach k in array array['post:', 'media:', 'story:'] loop
      perform public.flame_points_void(k || (case when tg_op = 'DELETE' then old.id else new.id end)::text);
    end loop;
    return null;
  end if;
  perform public.flame_points('post:' || new.id, new.author_id, 'post_created', new.id::text);
  if jsonb_array_length(coalesce(new.media, '[]'::jsonb)) > 0 or new.video_url is not null then
    perform public.flame_points('media:' || new.id, new.author_id, 'post_media', new.id::text);
  end if;
  if cardinality(new.share_sites) > 0 then
    perform public.flame_points('story:' || new.id, new.author_id, 'story_shared', new.id::text);
  end if;
  return null;
end $$;
drop trigger if exists points_feed_posts on public.feed_posts;
create trigger points_feed_posts after insert or delete or update of status, share_sites on public.feed_posts
  for each row execute function public.points_feed_posts();

-- Likes and loves: 1 to the member who reacts, 1 to the post's author. Not on one's own post.
create or replace function public.points_feed_reactions() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.feed_reactions := coalesce(new, old);
  author uuid;
begin
  if tg_op = 'DELETE' then
    perform public.flame_points_void('react:' || r.post_id || ':' || r.user_id);
    perform public.flame_points_void('reacted:' || r.post_id || ':' || r.user_id);
    return null;
  end if;
  select f.author_id into author from public.feed_posts f where f.id = r.post_id and f.status = 'published';
  if author is null or author = r.user_id then return null; end if;
  perform public.flame_points('react:' || r.post_id || ':' || r.user_id, r.user_id, 'reaction_given', r.post_id::text);
  perform public.flame_points('reacted:' || r.post_id || ':' || r.user_id, author, 'reaction_received', r.post_id::text, r.user_id);
  return null;
end $$;
drop trigger if exists points_feed_reactions on public.feed_reactions;
create trigger points_feed_reactions after insert or delete on public.feed_reactions
  for each row execute function public.points_feed_reactions();

-- Comments: 1 for commenting on someone else's post.
create or replace function public.points_feed_comments() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  author uuid;
begin
  if tg_op = 'DELETE' or new.status <> 'published' then
    perform public.flame_points_void('comment:' || (case when tg_op = 'DELETE' then old.id else new.id end));
    return null;
  end if;
  select f.author_id into author from public.feed_posts f where f.id = new.post_id;
  if author is null or author = new.author_id then return null; end if;
  perform public.flame_points('comment:' || new.id, new.author_id, 'comment_given', new.post_id::text);
  return null;
end $$;
drop trigger if exists points_feed_comments on public.feed_comments;
create trigger points_feed_comments after insert or delete or update of status on public.feed_comments
  for each row execute function public.points_feed_comments();

-- Shares: 2 to the member who shares, 1 to the author when someone else shares their post.
create or replace function public.points_post_shares() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  author uuid;
begin
  select f.author_id into author from public.feed_posts f where f.id = new.post_id and f.status = 'published';
  if author is null then return null; end if;
  perform public.flame_points('share:' || new.post_id || ':' || new.user_id, new.user_id, 'post_shared', new.post_id::text);
  perform public.flame_points('shared:' || new.post_id || ':' || new.user_id, author, 'reaction_received', new.post_id::text, new.user_id);
  return null;
end $$;
drop trigger if exists points_post_shares on public.post_shares;
create trigger points_post_shares after insert on public.post_shares
  for each row execute function public.points_post_shares();

-- Follows: 1 for following someone, 1 for gaining a follower. Unfollowing takes both back.
create or replace function public.points_member_follows() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.member_follows := coalesce(new, old);
begin
  if tg_op = 'DELETE' then
    perform public.flame_points_void('follow:' || r.follower_id || ':' || r.followee_id);
    perform public.flame_points_void('followed:' || r.follower_id || ':' || r.followee_id);
    return null;
  end if;
  perform public.flame_points('follow:' || r.follower_id || ':' || r.followee_id, r.follower_id, 'following', r.followee_id::text, r.followee_id);
  perform public.flame_points('followed:' || r.follower_id || ':' || r.followee_id, r.followee_id, 'follower_gained', r.follower_id::text, r.follower_id);
  return null;
end $$;
drop trigger if exists points_member_follows on public.member_follows;
create trigger points_member_follows after insert or delete on public.member_follows
  for each row execute function public.points_member_follows();

-- Friends: 2 each when a request is accepted. Unfriending takes both back.
create or replace function public.points_friendships() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.friendships := coalesce(new, old);
begin
  if tg_op = 'DELETE' or r.status <> 'accepted' then
    perform public.flame_points_void('friend:' || r.requester_id || ':' || r.addressee_id);
    perform public.flame_points_void('friend:' || r.addressee_id || ':' || r.requester_id);
    return null;
  end if;
  perform public.flame_points('friend:' || r.requester_id || ':' || r.addressee_id, r.requester_id, 'friend_added', r.addressee_id::text, r.addressee_id);
  perform public.flame_points('friend:' || r.addressee_id || ':' || r.requester_id, r.addressee_id, 'friend_added', r.requester_id::text, r.requester_id);
  return null;
end $$;
drop trigger if exists points_friendships on public.friendships;
create trigger points_friendships after insert or delete or update of status on public.friendships
  for each row execute function public.points_friendships();

-- Profile: 20 once, when name, mobile, city, business stage and photo are all filled in.
create or replace function public.points_profiles() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if nullif(btrim(coalesce(new.full_name, '')), '') is not null and nullif(btrim(coalesce(new.mobile, '')), '') is not null
     and nullif(btrim(coalesce(new.city, '')), '') is not null and new.business_stage is not null
     and nullif(btrim(coalesce(new.avatar_path, '')), '') is not null then
    perform public.flame_points('profile:' || new.id, new.id, 'member_profile_complete', new.id::text);
  end if;
  return null;
end $$;
drop trigger if exists points_profiles on public.profiles;
create trigger points_profiles after update of full_name, mobile, city, business_stage, avatar_path on public.profiles
  for each row execute function public.points_profiles();

-- Businesses in the directory: up to 3. Deleting one takes its points back.
create or replace function public.points_businesses() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.flame_points_void('biz:' || old.id);
    return null;
  end if;
  if new.owner_id is not null and (new.published or new.publication_status = 'published') then
    perform public.flame_points('biz:' || new.id, new.owner_id, 'business_listed', new.id::text);
  end if;
  return null;
end $$;
drop trigger if exists points_businesses on public.businesses;
create trigger points_businesses after insert or delete or update of published, publication_status on public.businesses
  for each row execute function public.points_businesses();

-- Group buys started by a member: 10, at most 2 in 7 days.
create or replace function public.points_deals() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.flame_points_void('groupbuy:' || old.id);
  elsif new.created_by is not null then
    perform public.flame_points('groupbuy:' || new.id, new.created_by, 'group_buy_posted', new.id::text);
  end if;
  return null;
end $$;
drop trigger if exists points_deals on public.deals;
create trigger points_deals after insert or delete on public.deals
  for each row execute function public.points_deals();

-- MarketplacePH storefront: the store and first product milestones (saved when the member syncs their store).
create or replace function public.points_member_milestones() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.key = 'mph:store' then
    perform public.flame_points('mphstore:' || new.user_id, new.user_id, 'mph_store_opened', 'mph:store');
  elsif new.key = 'mph:listing' then
    perform public.flame_points('mphfirst:' || new.user_id, new.user_id, 'mph_first_product', 'mph:listing');
  end if;
  return null;
end $$;
drop trigger if exists points_member_milestones on public.member_milestones;
create trigger points_member_milestones after insert on public.member_milestones
  for each row execute function public.points_member_milestones();

revoke all on function public.points_feed_posts() from public, anon, authenticated;
revoke all on function public.points_feed_reactions() from public, anon, authenticated;
revoke all on function public.points_feed_comments() from public, anon, authenticated;
revoke all on function public.points_post_shares() from public, anon, authenticated;
revoke all on function public.points_member_follows() from public, anon, authenticated;
revoke all on function public.points_friendships() from public, anon, authenticated;
revoke all on function public.points_profiles() from public, anon, authenticated;
revoke all on function public.points_businesses() from public, anon, authenticated;
revoke all on function public.points_deals() from public, anon, authenticated;
revoke all on function public.points_member_milestones() from public, anon, authenticated;

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.post_shares'::regclass;                              -- true
--   b. select has_function_privilege('authenticated', 'public.flame_points(text,uuid,text,text,uuid)', 'execute');  -- false
--   c. select count(*) from pg_trigger where tgname like 'points\_%' and not tgisinternal;                         -- 10
--   d. select pg_get_constraintdef(oid) like '%flameph%' from pg_constraint where conname = 'ecosystem_point_events_client_check'; -- true
--   e. select count(*) from public.ecosystem_point_events where client = 'flameph';                                -- 0 (nothing back-filled)
