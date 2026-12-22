-- 0064: Member business cards, real photos on every member, and mutual friends (owner ask, 22 Dec 2026).
--
-- Why: the Friends and Find members pages should feel like the Friends page members already know from Facebook.
-- Pressing a member's photo or name now opens their business card: who they are, their business, their FLAME PH badges
-- and points, and what they do on FLAME PH, with buttons to their directory listing and mini-website. Many members had a
-- blank circle because they never uploaded a photo; now the card falls back to their business logo, then a business
-- photo, then the photo from their Google or Facebook sign-in, before showing initials.
--
-- Additive only. No table is created or changed, nothing is deleted. Four read-only functions:
--   1. member_photo_of(uid)        internal: the best photo for one member (not callable from the browser).
--   2. member_photos(ids)          signed-in members: the photo for up to 100 members (active, not blocked).
--   3. mutual_friends(ids)         signed-in members: how many Friends the viewer shares with each of up to 100 members,
--                                  and up to 3 of them (for the small faces under a name).
--   4. member_business_card(key)   signed-in members: one member's business card, by member id or member code (FP-000123).
--                                  Never contact details (mobile, email); the listing's own page keeps its own rules.
--                                  Points: earned in total only (the level), never the balance or what was spent.
--
-- Undo: supabase/rollback/0064_member_business_cards_undo.sql. Tests (local copy only): supabase/tests/0064-database-tests.sql.

begin;

-- 1. The best photo for one member.
create or replace function public.member_photo_of(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  with b as (
    select x.logo_url, x.photos from public.businesses x
    where x.owner_id = uid and x.published and x.publication_status = 'published' and x.lifecycle_status = 'approved' and x.risk_level = 'low'
    order by x.verified desc, x.created_at limit 1
  ), sign_in as (
    select coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture') as url from auth.users u where u.id = uid
  )
  select coalesce(
    (select nullif(btrim(p.avatar_path), '') from public.profiles p where p.id = uid),
    (select nullif(btrim(b.logo_url), '') from b),
    (select nullif(btrim(b.photos[1]), '') from b),
    -- Only the sign-in photo hosts, only https (never a link a member typed).
    (select s.url from sign_in s where s.url ~ '^https://([a-z0-9-]+\.)*(googleusercontent\.com|fbsbx\.com|fbcdn\.net|graph\.facebook\.com)/' and char_length(s.url) <= 1000)
  );
$$;
revoke all on function public.member_photo_of(uuid) from public, anon, authenticated;

-- 2. Photos for a page of members.
create or replace function public.member_photos(ids uuid[]) returns table (id uuid, photo text)
language sql stable security definer set search_path = public as $$
  select p.id, public.member_photo_of(p.id)
  from public.profiles p
  where p.id = any (ids[1:100]) and p.status = 'active' and auth.uid() is not null and not public.is_blocked_between(p.id, auth.uid());
$$;
revoke all on function public.member_photos(uuid[]) from public, anon;
grant execute on function public.member_photos(uuid[]) to authenticated;

-- 3. Mutual Friends between the viewer and each member.
create or replace function public.mutual_friends(ids uuid[]) returns table (id uuid, mutual int, sample uuid[])
language sql stable security definer set search_path = public as $$
  with mine as (
    select case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end as friend
    from public.friendships f
    where f.status = 'accepted' and auth.uid() in (f.requester_id, f.addressee_id)
  ), theirs as (
    select t.id as target, case when f.requester_id = t.id then f.addressee_id else f.requester_id end as friend
    from unnest(ids[1:100]) as t(id)
    join public.friendships f on f.status = 'accepted' and t.id in (f.requester_id, f.addressee_id)
    where t.id <> auth.uid()
  ), both_ as (
    select th.target, th.friend from theirs th join mine m on m.friend = th.friend
    join public.profiles p on p.id = th.friend and p.status = 'active'
    where not public.is_blocked_between(th.friend, auth.uid())
  )
  select b.target, count(*)::int, (array_agg(b.friend order by b.friend))[1:3]
  from both_ b
  where auth.uid() is not null
  group by b.target;
$$;
revoke all on function public.mutual_friends(uuid[]) from public, anon;
grant execute on function public.mutual_friends(uuid[]) to authenticated;

-- 4. One member's business card.
create or replace function public.member_business_card(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  who uuid;
  p public.profiles%rowtype;
  biz jsonb;
  card jsonb;
begin
  if me is null or p_key is null then return null; end if;
  if p_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    who := p_key::uuid;
  elsif p_key ~* '^FP-[0-9]{1,12}$' then
    select x.id into who from public.profiles x where x.member_code = upper(p_key);
  else
    return null;
  end if;
  select * into p from public.profiles x where x.id = who and x.status = 'active';
  if not found or public.is_blocked_between(who, me) then return null; end if;

  select jsonb_build_object('name', x.name, 'slug', x.slug, 'sector', x.sector, 'subsector', x.subsector,
      'description', left(x.description, 400), 'logo', x.logo_url, 'photo', x.photos[1], 'verified', x.verified,
      'city', x.city, 'province', x.province)
    into biz
  from public.businesses x
  where x.owner_id = who and x.published and x.publication_status = 'published' and x.lifecycle_status = 'approved' and x.risk_level = 'low'
  order by x.verified desc, x.created_at limit 1;

  card := jsonb_build_object(
    'id', p.id,
    'member_code', p.member_code,
    'name', coalesce(nullif(btrim(p.full_name), ''), biz->>'name', 'FLAME PH member'),
    'photo', public.member_photo_of(p.id),
    'member_type', p.member_type,
    'tier', p.tier,
    'member_since', p.created_at,
    'city', coalesce(nullif(btrim(biz->>'city'), ''), nullif(btrim(p.city), '')),
    'province', coalesce(nullif(btrim(biz->>'province'), ''), nullif(btrim(p.province), '')),
    'industries', to_jsonb(coalesce(p.industries, '{}')),
    'business_stage', p.business_stage,
    'chapter', (select jsonb_build_object('id', c.id, 'name', c.name) from public.chapters c where c.id = p.chapter_id),
    'business', biz,
    'business_count', (select count(*) from public.businesses x where x.owner_id = who and x.published
      and x.publication_status = 'published' and x.lifecycle_status = 'approved' and x.risk_level = 'low'),
    'minisites', coalesce((select jsonb_agg(jsonb_build_object('slug', s.slug, 'name', s.name, 'category', s.category) order by s.updated_at desc)
      from (select * from public.member_minisites s where s.owner_id = who and s.published order by s.updated_at desc limit 3) s), '[]'::jsonb),
    'friends', (select count(*) from public.friendships f where f.status = 'accepted' and who in (f.requester_id, f.addressee_id)),
    'followers', (select count(*) from public.member_follows f where f.followee_id = who),
    'following', (select count(*) from public.member_follows f where f.follower_id = who),
    'groups', (select count(*) from public.group_members g where g.user_id = who),
    'posts', (select count(*) from public.feed_posts f where f.author_id = who and f.status = 'published'),
    'group_buys', (select count(*) from public.deal_participants d where d.user_id = who),
    'points_earned', coalesce((select r.earned from public.member_points_raw(who) r), 0),
    'follows_you', exists (select 1 from public.member_follows f where f.follower_id = who and f.followee_id = me),
    'is_me', who = me
  );
  return card;
end $$;
revoke all on function public.member_business_card(text) from public, anon;
grant execute on function public.member_business_card(text) to authenticated;

commit;
