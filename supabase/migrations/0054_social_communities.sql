-- 0054 FLAME PH Community Reach, Phase 1 (owner master prompt and Phase Zero report, 17 Dec 2026).
-- Additive only. Two new tables, one settings row, admin functions and one total function. Nothing existing is
-- changed or removed. Nothing public changes in Phase 1: the homepage, /impact and member Home do not read this yet.
--
--   1. social_communities: the registry of official FLAME PH groups, pages, channels and accounts (any platform),
--      with display settings. A community is public only when it is Active AND approved for public display.
--   2. social_community_counts: every verified member / follower / subscriber count ever entered. Append-only (no
--      edit, no delete, not even with the server key). The newest one is the current count, so history is automatic.
--   3. settings row community_reach: freshness rule chosen by the owner: Current up to 14 days, Update recommended up
--      to 45 days, Stale after that. Stale counts STAY in the total with a note (owner decision 17 Dec 2026).
--   4. Admin functions: only super admins and admins (owner decision: admins only). Each checks the caller itself.
--   5. community_reach_summary(): THE one calculation of the total, for the admin page now and the public pages in
--      Phase 2. Server key only (never called by visitors directly), so the hourly security scan stays quiet.
--   6. The owner's starting list of 33 Facebook links, saved as hidden DRAFTS (not public, not in the total) for an
--      admin to name, check and count.
--
-- Total = registered FLAMEPH.org members (the same count as "Registered members", from public_stats)
--       + the newest count of each community that is Active, approved for public display, included in the total and
--         has at least one count. Communities with no count yet are listed as "awaiting first count" and left out.
-- Row level security: on for both tables, with no grants to visitors or members. Everything goes through the
-- functions below. Undo: supabase/rollback/0054_social_communities_undo.sql. Apply inside begin/commit like 0045-0053.


-- 1. Platforms and kinds (a fixed list; "other" + a custom name covers new platforms without a rebuild).
create or replace function public.social_platform_keys() returns text[]
language sql immutable as $$
  select array['facebook', 'youtube', 'tiktok', 'instagram', 'linkedin', 'telegram', 'viber', 'whatsapp', 'threads', 'x',
               'discord', 'other'];
$$;

-- The web addresses each platform may use. "other" accepts any https address.
create or replace function public.social_url_ok(p_platform text, p_url text) returns boolean
language sql immutable as $$
  select p_url ~ '^https://[^[:space:]<>"'']+$' and char_length(p_url) <= 500 and (
    case p_platform
      when 'facebook'  then p_url ~* '^https://([a-z0-9-]+\.)?(facebook\.com|fb\.com|fb\.me)(/|$)'
      when 'youtube'   then p_url ~* '^https://([a-z0-9-]+\.)?(youtube\.com|youtu\.be)(/|$)'
      when 'tiktok'    then p_url ~* '^https://([a-z0-9-]+\.)?tiktok\.com(/|$)'
      when 'instagram' then p_url ~* '^https://([a-z0-9-]+\.)?instagram\.com(/|$)'
      when 'linkedin'  then p_url ~* '^https://([a-z0-9-]+\.)?linkedin\.com(/|$)'
      when 'telegram'  then p_url ~* '^https://(t\.me|telegram\.me|([a-z0-9-]+\.)?telegram\.org)(/|$)'
      when 'viber'     then p_url ~* '^https://([a-z0-9-]+\.)?viber\.com(/|$)'
      when 'whatsapp'  then p_url ~* '^https://([a-z0-9-]+\.)?(whatsapp\.com|wa\.me)(/|$)'
      when 'threads'   then p_url ~* '^https://([a-z0-9-]+\.)?threads\.(net|com)(/|$)'
      when 'x'         then p_url ~* '^https://([a-z0-9-]+\.)?(x\.com|twitter\.com)(/|$)'
      when 'discord'   then p_url ~* '^https://([a-z0-9-]+\.)?(discord\.gg|discord\.com)(/|$)'
      when 'other'     then true
      else false
    end);
$$;

-- One key per address, so the same group can't be added twice: no https, www., m. or web., no ?…/#…, no final slash,
-- lower case. facebook.com/groups/abc, https://m.facebook.com/groups/abc/ and …/groups/abc?ref=share are the same.
create or replace function public.social_url_key(p_url text) returns text
language sql immutable as $$
  select lower(regexp_replace(regexp_replace(regexp_replace(p_url, '^https?://(www\.|m\.|web\.|mobile\.)?', ''), '[?#].*$', ''), '/+$', ''));
$$;


-- 2. The registry.
create table if not exists public.social_communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  platform text not null check (platform = any (public.social_platform_keys())),
  platform_name text check (char_length(platform_name) between 2 and 40),
  kind text not null check (kind in ('group', 'page', 'channel', 'account', 'community', 'server')),
  account_id text check (char_length(account_id) between 1 and 120),
  url text not null check (public.social_url_ok(platform, url)),
  url_key text generated always as (public.social_url_key(url)) stored,
  description text check (char_length(description) <= 400),
  logo_path text check (char_length(logo_path) <= 300),
  brand text check (brand in ('flameph', 'marketplaceph', 'negosyodepot', 'managerspizza', 'academy', 'signature', 'fulfillment', 'chapters', 'other')),
  category text check (char_length(category) between 2 and 60),
  scope text not null default 'national' check (scope in ('national', 'regional', 'provincial', 'city', 'overseas')),
  region text check (char_length(region) <= 80),
  province text check (char_length(province) <= 80),
  city text check (char_length(city) <= 80),
  metric text not null check (metric in ('members', 'followers', 'subscribers')),
  cta_label text check (char_length(cta_label) between 2 and 24),
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  public_ok boolean not null default false,
  featured boolean not null default false,
  show_home boolean not null default true,
  show_impact boolean not null default true,
  in_total boolean not null default true,
  sort_order int not null default 100 check (sort_order between 0 and 9999),
  admin_note text check (char_length(admin_note) <= 1000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  check (platform <> 'other' or platform_name is not null),
  check (status <> 'archived' or archived_at is not null)
);
create unique index if not exists social_communities_url_key on public.social_communities (url_key);
create unique index if not exists social_communities_account on public.social_communities (platform, lower(account_id)) where account_id is not null;
create index if not exists social_communities_list on public.social_communities (status, sort_order, name);
alter table public.social_communities enable row level security;
revoke all on public.social_communities from anon, authenticated;

create table if not exists public.social_community_counts (
  id bigserial primary key,
  community_id uuid not null references public.social_communities(id) on delete restrict,
  metric text not null check (metric in ('members', 'followers', 'subscribers')),
  count bigint not null check (count between 0 and 999999999),
  approximate boolean not null default false,
  observed_at timestamptz not null,
  verified_at timestamptz not null default now(),
  method text not null default 'manual_check' check (method in ('manual_check', 'screenshot', 'platform_insights', 'other')),
  evidence_path text check (char_length(evidence_path) <= 300),
  note text check (char_length(note) <= 500),
  entered_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (observed_at <= verified_at + interval '1 hour')
);
create index if not exists social_community_counts_latest on public.social_community_counts (community_id, observed_at desc, id desc);
alter table public.social_community_counts enable row level security;
revoke all on public.social_community_counts from anon, authenticated;

-- History is append-only, for everyone including the server key. A wrong count is fixed by entering a new one.
create or replace function public.social_counts_append_only() returns trigger language plpgsql as $$
begin raise exception 'append_only'; end $$;
drop trigger if exists social_community_counts_append_only on public.social_community_counts;
create trigger social_community_counts_append_only before update or delete on public.social_community_counts
  for each row execute function public.social_counts_append_only();
-- A community with counts is archived, never deleted (the foreign key above also refuses it).

create or replace function public.social_communities_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists social_communities_touch on public.social_communities;
create trigger social_communities_touch before update on public.social_communities
  for each row execute function public.social_communities_touch();


-- 3. Freshness rule (owner: 14 days). Admins can change the numbers later; not secret.
insert into public.settings (key, value, is_public)
values ('community_reach', '{"fresh_days": 14, "stale_days": 45}'::jsonb, true)
on conflict (key) do nothing;


-- 4. Admin functions (super admin and admin only).
create or replace function public.community_guard() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
end $$;
revoke all on function public.community_guard() from public, anon;
grant execute on function public.community_guard() to authenticated;

-- Every community with its newest count and the one before it (for "up or down").
create or replace function public.community_admin_list()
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

-- Add (p_id null) or edit a community. Returns its id. Status changes go through community_set_status.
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

-- Draft -> Active, Active -> Archived, Archived -> Active (restore). Archiving also takes it off public display.
create or replace function public.community_set_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.community_guard();
  if p_status not in ('draft', 'active', 'archived') then raise exception 'bad_input'; end if;
  update public.social_communities set status = p_status, updated_by = auth.uid(),
         archived_at = case when p_status = 'archived' then now() else null end,
         public_ok = case when p_status = 'archived' then false else public_ok end
   where id = p_id;
  if not found then raise exception 'not_found'; end if;
end $$;
revoke all on function public.community_set_status(uuid, text) from public, anon;
grant execute on function public.community_set_status(uuid, text) to authenticated;

-- Save new counts for one or many communities in ONE step (all or nothing). p_rows: [{id, count, approximate,
-- observed_at, method, evidence_path, note}]. The metric is taken from the community. Archived ones are refused.
create or replace function public.community_record_counts(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; c public.social_communities%rowtype; n int := 0; v_count bigint; v_obs timestamptz;
begin
  perform public.community_guard();
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 500 then raise exception 'bad_input'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    select * into c from public.social_communities where id = (r->>'id')::uuid for update;
    if c.id is null then raise exception 'not_found'; end if;
    if c.status = 'archived' then raise exception 'archived'; end if;
    begin v_count := (r->>'count')::bigint; exception when others then raise exception 'bad_count'; end;
    if v_count is null or v_count < 0 or v_count > 999999999 then raise exception 'bad_count'; end if;
    v_obs := coalesce(nullif(r->>'observed_at', '')::timestamptz, now());
    if v_obs > now() + interval '1 hour' then raise exception 'future_date'; end if;
    insert into public.social_community_counts (community_id, metric, count, approximate, observed_at, method, evidence_path, note, entered_by)
    values (c.id, c.metric, v_count, coalesce((r->>'approximate')::boolean, false), v_obs,
            coalesce(nullif(r->>'method', ''), 'manual_check'), nullif(r->>'evidence_path', ''), nullif(btrim(r->>'note'), ''), auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.community_record_counts(jsonb) from public, anon;
grant execute on function public.community_record_counts(jsonb) to authenticated;

-- One community's count history, newest first, with the change from the count before it.
create or replace function public.community_history(p_id uuid)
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


-- 5. THE total. Server key only. Public fields only in "communities" (no notes, no evidence, no names of admins).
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


-- 6. The owner's starting list (17 Dec 2026): hidden drafts. Not public and not counted until an admin types the real
--    name, enters a count, makes it Active and ticks "Approved for public display". Facebook Pages (no /groups/) get
--    Follow / followers; groups get Join / members. Names are the address for now: an admin types the real name.
insert into public.social_communities (name, platform, kind, url, metric, status, admin_note)
select replace(replace(u, 'https://www.facebook.com/groups/', ''), 'https://www.facebook.com/', ''), 'facebook',
       case when u like '%/groups/%' then 'group' else 'page' end, u,
       case when u like '%/groups/%' then 'members' else 'followers' end, 'draft',
       'From the owner''s starting list (17 Dec 2026). Please type the real name, brand and area, then enter today''s count.'
  from unnest(array[
    'https://www.facebook.com/federationofmsmes',
    'https://www.facebook.com/mapilesrealtycorporateh',
    'https://www.facebook.com/ManagersPizzaPH',
    'https://www.facebook.com/YOBOBasketball',
    'https://www.facebook.com/ManagersPizzaVendo',
    'https://www.facebook.com/groups/bestjobsbulacanbymanagers',
    'https://www.facebook.com/groups/bakeryownersatpanadero',
    'https://www.facebook.com/groups/pizzabusinessownerssupplierssolutionsncr',
    'https://www.facebook.com/groups/pizzamanagersph',
    'https://www.facebook.com/groups/697544594841363',
    'https://www.facebook.com/groups/pizzamanagersbusinessownerssuppliersdavao',
    'https://www.facebook.com/groups/printingbusinesscommunity',
    'https://www.facebook.com/groups/topjobsgapancity',
    'https://www.facebook.com/groups/mapilesrealtycorporatehope',
    'https://www.facebook.com/groups/pinoyimportcommunityassociation',
    'https://www.facebook.com/groups/federationofmsmes',
    'https://www.facebook.com/groups/topjobscabanatuancity',
    'https://www.facebook.com/groups/337221301214977',
    'https://www.facebook.com/groups/1454539858640844',
    'https://www.facebook.com/groups/bestjobhiringphilippines',
    'https://www.facebook.com/groups/1156059764805456',
    'https://www.facebook.com/groups/ofwworldwideassociation',
    'https://www.facebook.com/groups/bestfranchisebusinessph',
    'https://www.facebook.com/groups/ofwpinoynegosyo',
    'https://www.facebook.com/groups/bestjobhiringmanila',
    'https://www.facebook.com/groups/freemanagerspizzaworkshop',
    'https://www.facebook.com/groups/bestjobsnuevaecijabymanagers',
    'https://www.facebook.com/groups/topjobsmeycauayancity',
    'https://www.facebook.com/groups/pizzabusinessownerssupplierssolutionsregion4a',
    'https://www.facebook.com/groups/pizzabossphbulacan',
    'https://www.facebook.com/groups/kafame',
    'https://www.facebook.com/groups/pizzamanagerssmallbusinessessupplierscebu',
    'https://www.facebook.com/groups/pizzabusinessownerssuppliersmindanao'
  ]) as u
on conflict (url_key) do nothing;


-- Checks to run after applying (each should return the value shown):
--   a. select count(*) from information_schema.tables where table_schema = 'public'
--        and table_name in ('social_communities', 'social_community_counts');                                -- 2
--   b. select bool_and(relrowsecurity) from pg_class where oid in ('public.social_communities'::regclass,
--        'public.social_community_counts'::regclass);                                                          -- true
--   c. select count(*), count(*) filter (where status = 'draft' and not public_ok) from public.social_communities; -- 33, 33
--   d. select count(*) from public.social_community_counts;                                                    -- 0
--   e. select has_function_privilege('anon', 'public.community_reach_summary()', 'execute');                 -- false
--   f. select (public.community_reach_summary()->>'reach_total')::bigint
--        = (public.public_stats()->>'members')::bigint;                                                        -- true
--   g. select value from public.settings where key = 'community_reach';              -- {"fresh_days": 14, "stale_days": 45}
