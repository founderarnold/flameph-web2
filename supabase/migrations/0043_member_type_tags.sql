-- Member type tags and "Find members by type".
-- Signed-in members see each member's profile type (the one they picked themselves on their profile: Business owner,
-- Employed planning a business, Professional or expert, Manufacturer or supplier, Community leader, Investor or funder)
-- as a small tag on member cards, and can filter Find members by one or more types.
--
-- Additive only. No table, column, row, trigger or policy is added, changed or removed; row level security is untouched.
-- Two existing read-only functions are rebuilt with one extra piece each, and keep every privacy rule they had:
--   member_cards_v2  now also returns member_type (signed-in members only, active members only, blocked people left out)
--   find_members     takes one new optional list p_types (empty = all types, exactly as before)
-- The type was already partly visible to members: investor_labels (0026) shows "Investor or funder" on names.
-- The site keeps working before this is applied (no tags, the type filter waits) and after it (old calls still work,
-- the new parameter is optional and the new column is extra).
-- Rollback: supabase/rollback/0043_member_type_tags_undo.sql


-- 1. Member cards: same as 0040, plus member_type. A new returned column needs drop and create (same grants after).
drop function if exists public.member_cards_v2(uuid[]);
create or replace function public.member_cards_v2(ids uuid[])
returns table (id uuid, person_name text, business_name text, slug text, sector text, subsector text, city text, province text,
  chapter_id uuid, avatar_path text, logo_url text, verified boolean, followers int, member_type text)
language sql stable security definer set search_path = public as $$
  select p.id,
    coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(b.name), ''), 'FLAME PH member'),
    nullif(btrim(b.name), ''), b.slug, b.sector, b.subsector,
    coalesce(nullif(btrim(b.city), ''), nullif(btrim(p.city), '')), coalesce(nullif(btrim(b.province), ''), nullif(btrim(p.province), '')),
    p.chapter_id, p.avatar_path, b.logo_url, coalesce(b.verified, false),
    (select count(*) from public.member_follows f where f.followee_id = p.id)::int,
    p.member_type
  from public.profiles p
  left join lateral (
    select x.name, x.slug, x.sector, x.subsector, x.city, x.province, x.logo_url, x.verified from public.businesses x
    where x.owner_id = p.id and x.published and x.publication_status = 'published' and x.lifecycle_status = 'approved' and x.risk_level = 'low'
    order by x.verified desc, x.created_at limit 1
  ) b on true
  where p.id = any (ids[1:100]) and p.status = 'active' and auth.uid() is not null and not public.is_blocked_between(p.id, auth.uid());
$$;
revoke all on function public.member_cards_v2(uuid[]) from public, anon;
grant execute on function public.member_cards_v2(uuid[]) to authenticated;

-- 2. Find members: same as 0041, plus p_types. A new parameter needs drop and create (same grants after).
drop function if exists public.find_members(text, text, text, text[], text, uuid, boolean, boolean, boolean, int, int);
create or replace function public.find_members(p_q text default null, p_industry text default null, p_category text default null,
  p_provinces text[] default null, p_city text default null, p_chapter uuid default null, p_verified boolean default false,
  p_minisite boolean default false, p_exclude_followed boolean default false, max_rows int default 60, p_offset int default 0,
  p_types text[] default null)
returns table (user_id uuid, total bigint)
language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, nullif(lower(btrim(p.province)), '') as province, nullif(lower(btrim(p.city)), '') as city, p.chapter_id,
      array(select distinct x from unnest(coalesce(p.industries, '{}')
        || coalesce((select array_agg(b.sector) from public.businesses b where b.owner_id = p.id and b.sector is not null), '{}')) x) as wants
    from public.profiles p where p.id = auth.uid() and p.status = 'active'
  ),
  biz as (
    select distinct on (x.owner_id) x.owner_id, x.name, x.sector, x.subsector, x.city, x.province, x.verified, x.logo_url
    from public.businesses x
    where x.published and x.publication_status = 'published' and x.lifecycle_status = 'approved' and x.risk_level = 'low'
    order by x.owner_id, x.verified desc, x.created_at
  ),
  cand as (
    select p.id, p.created_at, p.member_type, b.owner_id is not null as has_biz,
      coalesce(b.verified, false) as verified,
      (p.avatar_path is not null or b.logo_url is not null) as has_photo,
      lower(btrim(coalesce(b.city, p.city, ''))) as city, lower(btrim(coalesce(b.province, p.province, ''))) as province,
      p.chapter_id, coalesce(p.industries, '{}') || array_remove(array[b.sector], null) as inds, b.subsector,
      coalesce(p.full_name, '') || ' ' || coalesce(b.name, '') as names
    from public.profiles p
    cross join me
    left join biz b on b.owner_id = p.id
    where p.id <> me.id and p.status = 'active' and not p.hide_from_suggestions
      and (nullif(btrim(p.full_name), '') is not null or b.owner_id is not null)
      and not public.is_blocked_between(p.id, me.id)
      and not exists (select 1 from public.member_mutes m where m.muter_id = me.id and m.muted_id = p.id)
      and (not p_exclude_followed or not exists (select 1 from public.member_follows f where f.follower_id = me.id and f.followee_id = p.id))
  ),
  hits as (
    select c.*, count(*) over () as total from cand c cross join me
    where (nullif(btrim(p_industry), '') is null or p_industry = any (c.inds))
      and (nullif(btrim(p_category), '') is null or c.subsector ilike btrim(p_category))
      and (p_provinces is null or cardinality(p_provinces) = 0 or c.province = any (select lower(btrim(x)) from unnest(p_provinces) x))
      and (nullif(btrim(p_city), '') is null or c.city like '%' || lower(btrim(p_city)) || '%')
      and (p_chapter is null or c.chapter_id = p_chapter)
      and (not coalesce(p_verified, false) or c.verified)
      and (p_types is null or cardinality(p_types) = 0 or c.member_type = any (p_types))
      and (not coalesce(p_minisite, false) or exists (select 1 from public.member_minisites s where s.owner_id = c.id and s.published))
      and (nullif(btrim(p_q), '') is null or c.names ilike '%' || btrim(p_q) || '%' or c.city like '%' || lower(btrim(p_q)) || '%'
        or c.province like '%' || lower(btrim(p_q)) || '%' or coalesce(c.subsector, '') ilike '%' || btrim(p_q) || '%')
  )
  select h.id, h.total from hits h cross join me
  order by
    (me.city is not null and h.city = me.city)::int * 5 + (me.chapter_id is not null and h.chapter_id = me.chapter_id)::int * 4
    + (me.province is not null and h.province = me.province)::int * 3 + (h.inds && me.wants)::int * 2
    + h.has_photo::int * 2 + h.verified::int + h.has_biz::int desc,
    h.created_at desc
  limit least(greatest(max_rows, 1), 60) offset greatest(p_offset, 0);
$$;
revoke all on function public.find_members(text, text, text, text[], text, uuid, boolean, boolean, boolean, int, int, text[]) from public, anon;
grant execute on function public.find_members(text, text, text, text[], text, uuid, boolean, boolean, boolean, int, int, text[]) to authenticated;

