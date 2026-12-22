-- Undo 0065: puts back the 0064 business card function and removes the new profile columns.
-- WARNING: dropping the columns deletes what members typed in them (cover photo link, headline, ID tags, business
-- background, products or services, looking for, website, Facebook page, affiliations, ID switches). Take a backup of
-- those columns first, for example:
--   create table backup_0065_profiles as select id, cover_path, headline, id_tags, about_business, offerings, looking_for,
--     website_url, facebook_url, affiliations, show_affiliations, id_show_mobile, id_show_website, id_show_facebook from public.profiles;
begin;
-- The 0064 version of the business card (without the 0065 fields).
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

alter table public.profiles
  drop constraint if exists profiles_cover_path_check,
  drop constraint if exists profiles_headline_check,
  drop constraint if exists profiles_id_tags_check,
  drop constraint if exists profiles_about_texts_check,
  drop constraint if exists profiles_links_check,
  drop constraint if exists profiles_affiliations_check,
  drop column if exists cover_path, drop column if exists headline, drop column if exists id_tags,
  drop column if exists about_business, drop column if exists offerings, drop column if exists looking_for,
  drop column if exists website_url, drop column if exists facebook_url, drop column if exists affiliations,
  drop column if exists show_affiliations, drop column if exists id_show_mobile, drop column if exists id_show_website,
  drop column if exists id_show_facebook;
commit;
