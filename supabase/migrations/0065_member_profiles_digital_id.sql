-- 0065: Richer member profiles and the premium FLAME PH digital ID (owner ask, 22 Dec 2026).
--
-- Why: members asked to show more about themselves when another member opens their business card, and to carry a
-- realistic, printable FLAME PH digital ID with their face photo. This adds, on the member's own profile:
--   * a cover photo (cover_path), like the cover on a Facebook profile;
--   * a headline or position ("Founder & CEO") and up to 3 short ID tags ("Baker | Caterer | Mentor");
--   * business background, products or services, and what they are looking for from other FLAME PH members;
--   * links to their website and Facebook page;
--   * affiliations and positions in other organisations (Rotary, Knights of Columbus, Eagles ...), shown only when the
--     member turns on show_affiliations;
--   * three switches for what the digital ID shows: mobile number, website, Facebook page. All off by default, so no
--     contact detail appears anywhere until the member chooses it.
--
-- Additive only: new nullable columns (or columns with a safe default) on public.profiles and a new version of
-- member_business_card(text) that returns the new fields. Members already update their own profile row (0001
-- profiles_self_update); protect_profile_fields() is untouched, so tier, status and member code stay protected.
-- Contact details reach other members ONLY through member_business_card, and only the ones the member switched on.
--
-- Undo: supabase/rollback/0065_member_profiles_digital_id_undo.sql. Tests (local copy only):
-- supabase/tests/0065-database-tests.sql.

begin;

alter table public.profiles
  add column if not exists cover_path text,
  add column if not exists headline text,
  add column if not exists id_tags text[] not null default '{}',
  add column if not exists about_business text,
  add column if not exists offerings text,
  add column if not exists looking_for text,
  add column if not exists website_url text,
  add column if not exists facebook_url text,
  add column if not exists affiliations jsonb not null default '[]'::jsonb,
  add column if not exists show_affiliations boolean not null default false,
  add column if not exists id_show_mobile boolean not null default false,
  add column if not exists id_show_website boolean not null default false,
  add column if not exists id_show_facebook boolean not null default false;

do $$ begin
  alter table public.profiles add constraint profiles_cover_path_check check (cover_path is null or char_length(cover_path) <= 300);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_headline_check check (headline is null or char_length(headline) <= 80);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_id_tags_check
    check (cardinality(id_tags) <= 3 and coalesce(char_length(array_to_string(id_tags, '')), 0) <= 90);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_about_texts_check check (
    coalesce(char_length(about_business), 0) <= 800 and coalesce(char_length(offerings), 0) <= 800 and coalesce(char_length(looking_for), 0) <= 800);
exception when duplicate_object then null; end $$;
do $$ begin
  -- Only web links (never javascript: or data: links), as the listing editor already requires for businesses.
  alter table public.profiles add constraint profiles_links_check check (
    (website_url is null or (char_length(website_url) <= 300 and website_url ~* '^https?://[^\s<>"]+$'))
    and (facebook_url is null or (char_length(facebook_url) <= 300 and facebook_url ~* '^https://([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)(/[^\s<>"]*)?$')));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_affiliations_check check (
    jsonb_typeof(affiliations) = 'array' and jsonb_array_length(affiliations) <= 6 and char_length(affiliations::text) <= 2000);
exception when duplicate_object then null; end $$;

-- One member's business card: 0064 plus the new profile fields. Contact details only when the member switched them on.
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
      'city', x.city, 'province', x.province, 'website_url', x.website_url, 'facebook_url', x.facebook_url)
    into biz
  from public.businesses x
  where x.owner_id = who and x.published and x.publication_status = 'published' and x.lifecycle_status = 'approved' and x.risk_level = 'low'
  order by x.verified desc, x.created_at limit 1;

  card := jsonb_build_object(
    'id', p.id,
    'member_code', p.member_code,
    'name', coalesce(nullif(btrim(p.full_name), ''), biz->>'name', 'FLAME PH member'),
    'photo', public.member_photo_of(p.id),
    'own_photo', nullif(btrim(p.avatar_path), '') is not null,
    'cover', nullif(btrim(p.cover_path), ''),
    'member_type', p.member_type,
    'tier', p.tier,
    'status', p.status,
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
    'is_me', who = me,
    -- 0065: richer profile.
    'headline', nullif(btrim(p.headline), ''),
    'id_tags', to_jsonb(coalesce(p.id_tags, '{}')),
    'about_business', nullif(btrim(p.about_business), ''),
    'offerings', nullif(btrim(p.offerings), ''),
    'looking_for', nullif(btrim(p.looking_for), ''),
    'affiliations', case when p.show_affiliations then p.affiliations else '[]'::jsonb end,
    'show_affiliations', p.show_affiliations,
    -- Shown on the digital ID and the card only when the member switched each one on.
    'id_mobile', case when p.id_show_mobile then nullif(btrim(p.mobile), '') end,
    'id_website', case when p.id_show_website then coalesce(nullif(btrim(p.website_url), ''), nullif(btrim(biz->>'website_url'), '')) end,
    'id_facebook', case when p.id_show_facebook then coalesce(nullif(btrim(p.facebook_url), ''), nullif(btrim(biz->>'facebook_url'), '')) end,
    'id_show', jsonb_build_object('mobile', p.id_show_mobile, 'website', p.id_show_website, 'facebook', p.id_show_facebook)
  );
  return card;
end $$;
revoke all on function public.member_business_card(text) from public, anon;
grant execute on function public.member_business_card(text) to authenticated;

commit;
