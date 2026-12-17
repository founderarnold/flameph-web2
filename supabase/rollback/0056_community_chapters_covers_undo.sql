-- Undo for 0056_community_chapters_covers.sql. Run only if the owner asks to take Phase 6 back out. Take a backup first.
-- What it does: counts still WAITING for approval and REJECTED counts are deleted (otherwise they would start counting
-- once the approval mark is gone); approved counts are kept. Chapter and cover settings are dropped (cover pictures
-- stay in the media bucket under communities/covers/ and can be removed by hand). The 0054 functions come back exactly.
-- Deploy the website code from before Phase 6 first (or together): the Phase 6 pages need these functions.

begin;
drop function if exists public.community_area_record_counts(jsonb);
drop function if exists public.community_area_save(uuid, jsonb);
drop function if exists public.community_area_list();
drop function if exists public.community_review_counts(bigint[], text, text);
drop function if exists public.community_pending_counts();

alter table public.social_community_counts disable trigger social_community_counts_append_only;
delete from public.social_community_counts where review_status <> 'approved';
alter table public.social_community_counts enable trigger social_community_counts_append_only;

-- The 0054 versions (copied from supabase/migrations/0054_social_communities.sql).
create or replace function public.social_counts_append_only() returns trigger language plpgsql as $$
begin raise exception 'append_only'; end $$;

create or replace function public.community_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_url text := btrim(p->>'url'); v_platform text := p->>'platform';
begin
  perform public.community_guard();
  if v_url is null or not public.social_url_ok(v_platform, v_url) then raise exception 'bad_url'; end if;
  if exists (select 1 from public.social_communities c where c.url_key = public.social_url_key(v_url) and c.id is distinct from p_id) then
    raise exception 'duplicate_url';
  end if;
  if nullif(btrim(p->>'account_id'), '') is not null and exists (select 1 from public.social_communities c
       where c.platform = v_platform and lower(c.account_id) = lower(btrim(p->>'account_id')) and c.id is distinct from p_id) then
    raise exception 'duplicate_account';
  end if;
  if p_id is null then
    insert into public.social_communities (name, platform, platform_name, kind, account_id, url, description, logo_path, brand,
      category, scope, region, province, city, metric, cta_label, public_ok, featured, show_home, show_impact, in_total,
      sort_order, admin_note, created_by, updated_by)
    values (btrim(p->>'name'), v_platform, nullif(btrim(p->>'platform_name'), ''), p->>'kind', nullif(btrim(p->>'account_id'), ''),
      v_url, nullif(btrim(p->>'description'), ''), nullif(p->>'logo_path', ''), nullif(p->>'brand', ''),
      nullif(btrim(p->>'category'), ''), coalesce(nullif(p->>'scope', ''), 'national'), nullif(btrim(p->>'region'), ''),
      nullif(btrim(p->>'province'), ''), nullif(btrim(p->>'city'), ''), p->>'metric', nullif(btrim(p->>'cta_label'), ''),
      coalesce((p->>'public_ok')::boolean, false), coalesce((p->>'featured')::boolean, false),
      coalesce((p->>'show_home')::boolean, true), coalesce((p->>'show_impact')::boolean, true),
      coalesce((p->>'in_total')::boolean, true), coalesce((p->>'sort_order')::int, 100),
      nullif(btrim(p->>'admin_note'), ''), auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.social_communities set
      name = btrim(p->>'name'), platform = v_platform, platform_name = nullif(btrim(p->>'platform_name'), ''), kind = p->>'kind',
      account_id = nullif(btrim(p->>'account_id'), ''), url = v_url, description = nullif(btrim(p->>'description'), ''),
      logo_path = case when p ? 'logo_path' then nullif(p->>'logo_path', '') else logo_path end,
      brand = nullif(p->>'brand', ''), category = nullif(btrim(p->>'category'), ''),
      scope = coalesce(nullif(p->>'scope', ''), 'national'), region = nullif(btrim(p->>'region'), ''),
      province = nullif(btrim(p->>'province'), ''), city = nullif(btrim(p->>'city'), ''), metric = p->>'metric',
      cta_label = nullif(btrim(p->>'cta_label'), ''), public_ok = coalesce((p->>'public_ok')::boolean, false),
      featured = coalesce((p->>'featured')::boolean, false), show_home = coalesce((p->>'show_home')::boolean, true),
      show_impact = coalesce((p->>'show_impact')::boolean, true), in_total = coalesce((p->>'in_total')::boolean, true),
      sort_order = coalesce((p->>'sort_order')::int, 100), admin_note = nullif(btrim(p->>'admin_note'), ''),
      updated_by = auth.uid()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'not_found'; end if;
  end if;
  return v_id;
end $$;
revoke all on function public.community_save(uuid, jsonb) from public, anon;
grant execute on function public.community_save(uuid, jsonb) to authenticated;

drop function if exists public.community_admin_list();
create function public.community_admin_list()
returns table (id uuid, name text, platform text, platform_name text, kind text, account_id text, url text, description text,
  logo_path text, brand text, category text, scope text, region text, province text, city text, metric text, cta_label text,
  status text, public_ok boolean, featured boolean, show_home boolean, show_impact boolean, in_total boolean, sort_order int,
  admin_note text, created_at timestamptz, updated_at timestamptz, archived_at timestamptz,
  count bigint, approximate boolean, observed_at timestamptz, verified_at timestamptz, previous_count bigint, counts_saved bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.community_guard();
  return query
  select c.id, c.name, c.platform, c.platform_name, c.kind, c.account_id, c.url, c.description, c.logo_path, c.brand, c.category,
         c.scope, c.region, c.province, c.city, c.metric, c.cta_label, c.status, c.public_ok, c.featured, c.show_home,
         c.show_impact, c.in_total, c.sort_order, c.admin_note, c.created_at, c.updated_at, c.archived_at,
         l.count, l.approximate, l.observed_at, l.verified_at, p.count,
         (select count(*) from public.social_community_counts n where n.community_id = c.id)
    from public.social_communities c
    left join lateral (select k.count, k.approximate, k.observed_at, k.verified_at from public.social_community_counts k
                        where k.community_id = c.id order by k.observed_at desc, k.id desc limit 1) l on true
    left join lateral (select k.count from public.social_community_counts k
                        where k.community_id = c.id order by k.observed_at desc, k.id desc offset 1 limit 1) p on true
   order by c.status = 'archived', c.sort_order, lower(c.name);
end $$;
revoke all on function public.community_admin_list() from public, anon;
grant execute on function public.community_admin_list() to authenticated;

drop function if exists public.community_history(uuid);
create function public.community_history(p_id uuid)
returns table (id bigint, count bigint, change bigint, approximate boolean, observed_at timestamptz, verified_at timestamptz,
  method text, evidence_path text, note text, entered_by_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.community_guard();
  return query
  select k.id, k.count, k.count - lag(k.count) over (order by k.observed_at, k.id), k.approximate, k.observed_at, k.verified_at,
         k.method, k.evidence_path, k.note, pr.full_name
    from public.social_community_counts k left join public.profiles pr on pr.id = k.entered_by
   where k.community_id = p_id
   order by k.observed_at desc, k.id desc;
end $$;
revoke all on function public.community_history(uuid) from public, anon;
grant execute on function public.community_history(uuid) to authenticated;

create or replace function public.community_reach_summary() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare fresh int; stale int; members bigint; out jsonb;
begin
  select coalesce((value->>'fresh_days')::int, 14), coalesce((value->>'stale_days')::int, 45)
    into fresh, stale from public.settings where key = 'community_reach';
  fresh := coalesce(fresh, 14); stale := greatest(coalesce(stale, 45), fresh);
  -- Same rule as "Registered members" in public_stats: members whose email is confirmed.
  select count(*) into members from public.profiles p join auth.users u on u.id = p.id where u.email_confirmed_at is not null;

  with latest as (
    select distinct on (k.community_id) k.community_id, k.count, k.approximate, k.observed_at, k.verified_at
      from public.social_community_counts k order by k.community_id, k.observed_at desc, k.id desc
  ), c as (
    select s.*, l.count, l.approximate, l.observed_at, l.verified_at,
           case when l.count is null then 'awaiting'
                when l.verified_at >= now() - make_interval(days => fresh) then 'current'
                when l.verified_at >= now() - make_interval(days => stale) then 'update_recommended'
                else 'stale' end as freshness,
           (s.status = 'active' and s.public_ok) as is_public
      from public.social_communities s left join latest l on l.community_id = s.id
  ), inc as (
    select * from c where is_public and in_total and count is not null
  )
  select jsonb_build_object(
    'registered_members', members,
    'communities_total', (select count(*) from c where status <> 'archived'),
    'communities_active', (select count(*) from c where status = 'active'),
    'communities_public', (select count(*) from c where is_public),
    'communities_featured', (select count(*) from c where is_public and featured),
    'communities_draft', (select count(*) from c where status = 'draft'),
    'communities_in_total', (select count(*) from inc),
    'awaiting_first_count', (select count(*) from c where status = 'active' and count is null),
    'needs_update', (select count(*) from c where status = 'active' and freshness in ('update_recommended', 'stale')),
    'stale_in_total', (select count(*) from inc where freshness = 'stale'),
    'older_in_total', (select count(*) from inc where freshness in ('update_recommended', 'stale')),
    'approximate', coalesce((select bool_or(approximate) from inc), false),
    'social_total', coalesce((select sum(count) from inc), 0),
    'reach_total', members + coalesce((select sum(count) from inc), 0),
    'oldest_verified_at', (select min(verified_at) from inc),
    'latest_verified_at', (select max(verified_at) from inc),
    'by_platform', coalesce((select jsonb_agg(jsonb_build_object('platform', platform, 'kind', kind, 'metric', metric,
        'communities', n, 'total', t) order by t desc) from (
        select platform, case when platform = 'facebook' then kind else null end as kind, metric, count(*) n, sum(count) t
          from inc group by 1, 2, 3) x), '[]'::jsonb),
    'communities', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'platform', platform,
        'platform_name', platform_name, 'kind', kind, 'url', url, 'description', description, 'logo_path', logo_path,
        'brand', brand, 'category', category, 'scope', scope, 'region', region, 'province', province, 'city', city,
        'metric', metric, 'cta_label', cta_label, 'featured', featured, 'show_home', show_home, 'show_impact', show_impact,
        'in_total', in_total, 'count', count, 'approximate', approximate, 'verified_at', verified_at,
        'freshness', freshness, 'created_at', created_at)
        order by featured desc, sort_order, lower(name)) from c where is_public), '[]'::jsonb),
    'fresh_days', fresh,
    'stale_days', stale,
    'generated_at', now()
  ) into out;
  return out;
end $$;
revoke all on function public.community_reach_summary() from public, anon, authenticated;
grant execute on function public.community_reach_summary() to service_role;

drop function if exists public.community_area_ok(uuid);
drop index if exists public.social_community_counts_pending;
alter table public.social_community_counts drop column if exists review_note, drop column if exists reviewed_at,
  drop column if exists reviewed_by, drop column if exists review_status;
drop index if exists public.social_communities_chapter;
alter table public.social_communities drop column if exists cover_path, drop column if exists chapter_id;
commit;
