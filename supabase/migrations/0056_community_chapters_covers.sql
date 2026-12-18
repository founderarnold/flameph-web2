-- 0056 FLAME PH Community Reach, Phase 6: chapter leaders manage their own area, and cover pictures for the cards
-- (owner ask 18 Dec 2026, 6:18 AM Manila; owner GO 6:24 AM with both defaults YES:
--   1. a chapter leader's count waits for an admin's approval before it counts;
--   2. a chapter leader can add new communities for their area as hidden drafts).
--
-- Additive. Nothing is removed and nothing public changes when this is applied:
--   1. social_communities gets two optional boxes: chapter_id (the chapter / area it belongs to) and cover_path (a wide
--      cover picture in the public "media" bucket, under communities/covers/). Both empty for every existing community.
--   2. social_community_counts gets an approval mark: review_status approved / pending / rejected, plus who decided and
--      when. Every existing count is marked approved, so the total stays exactly the same. Counts stay append-only: the
--      ONLY change ever allowed to a saved count is an admin deciding a pending one (approved or rejected), once.
--   3. Admins: community_save also saves the chapter and the cover; community_admin_list also returns them and the
--      number of counts waiting; community_pending_counts() and community_review_counts() are the "Waiting for approval"
--      list. Admin counts are approved at once, as before.
--   4. Chapter leaders (the chapter already on their role, via my_chapter_ids() from 0045): community_area_list(),
--      community_area_save() (add, or edit their own DRAFTS only, always hidden), community_area_record_counts() (their
--      counts wait for approval) and community_history() (now also for their own communities). They can never show a
--      community on the website, feature it, archive it, change its chapter or upload a cover.
--   5. The total (community_reach_summary) and every "latest count" use approved counts only, and the public list
--      includes cover_path.
--
-- REUSED: is_admin(), my_chapter_ids() (0045), community_guard() (0054, admins only, unchanged), social_url_ok/_key,
-- the "media" bucket (covers are uploaded by the website's server after the admin check, like logos; no storage rule
-- changes). Row level security unchanged (still no grants on the tables). Undo: supabase/rollback/0056_..._undo.sql.
-- Tests (local copy only): supabase/tests/0056-database-tests.sql. Apply inside begin/commit like 0045-0055.


-- 1. Chapter and cover on each community.
alter table public.social_communities add column if not exists chapter_id uuid references public.chapters (id) on delete set null;
alter table public.social_communities add column if not exists cover_path text check (char_length(cover_path) <= 300);
create index if not exists social_communities_chapter on public.social_communities (chapter_id) where chapter_id is not null;


-- 2. Approval mark on each count. Existing rows get 'approved' (adding a column does not fire the append-only trigger).
alter table public.social_community_counts add column if not exists review_status text not null default 'approved'
  check (review_status in ('approved', 'pending', 'rejected'));
alter table public.social_community_counts add column if not exists reviewed_by uuid references auth.users (id) on delete set null;
alter table public.social_community_counts add column if not exists reviewed_at timestamptz;
alter table public.social_community_counts add column if not exists review_note text check (char_length(review_note) <= 300);
create index if not exists social_community_counts_pending on public.social_community_counts (created_at) where review_status = 'pending';

-- Still append-only. The one exception: a PENDING count may be decided once (approved or rejected), changing only the
-- decision fields. Deleting is always refused.
create or replace function public.social_counts_append_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.review_status = 'pending' and new.review_status in ('approved', 'rejected')
     and (new.id, new.community_id, new.metric, new.count, new.approximate, new.observed_at, new.verified_at, new.method,
          new.evidence_path, new.note, new.entered_by, new.created_at)
         is not distinct from
         (old.id, old.community_id, old.metric, old.count, old.approximate, old.observed_at, old.verified_at, old.method,
          old.evidence_path, old.note, old.entered_by, old.created_at) then
    return new;
  end if;
  raise exception 'append_only';
end $$;


-- 3. Who may work on a community's area: admins everywhere; a chapter leader only for their own chapter(s).
create or replace function public.community_area_ok(p_chapter uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (p_chapter is not null and p_chapter in (select public.my_chapter_ids()));
$$;
revoke all on function public.community_area_ok(uuid) from public, anon;
grant execute on function public.community_area_ok(uuid) to authenticated;

-- Admin add / edit: as in 0054, plus chapter_id and cover_path when the form sends them (missing keys keep the value).
create or replace function public.community_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_url text := btrim(p->>'url'); v_platform text := p->>'platform'; v_chapter uuid;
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
  if nullif(p->>'chapter_id', '') is not null then
    begin v_chapter := (p->>'chapter_id')::uuid; exception when others then raise exception 'bad_chapter'; end;
    if not exists (select 1 from public.chapters where id = v_chapter) then raise exception 'bad_chapter'; end if;
  end if;
  if p_id is null then
    insert into public.social_communities (name, platform, platform_name, kind, account_id, url, description, logo_path, brand,
      category, scope, region, province, city, metric, cta_label, public_ok, featured, show_home, show_impact, in_total,
      sort_order, admin_note, chapter_id, cover_path, created_by, updated_by)
    values (btrim(p->>'name'), v_platform, nullif(btrim(p->>'platform_name'), ''), p->>'kind', nullif(btrim(p->>'account_id'), ''),
      v_url, nullif(btrim(p->>'description'), ''), nullif(p->>'logo_path', ''), nullif(p->>'brand', ''),
      nullif(btrim(p->>'category'), ''), coalesce(nullif(p->>'scope', ''), 'national'), nullif(btrim(p->>'region'), ''),
      nullif(btrim(p->>'province'), ''), nullif(btrim(p->>'city'), ''), p->>'metric', nullif(btrim(p->>'cta_label'), ''),
      coalesce((p->>'public_ok')::boolean, false), coalesce((p->>'featured')::boolean, false),
      coalesce((p->>'show_home')::boolean, true), coalesce((p->>'show_impact')::boolean, true),
      coalesce((p->>'in_total')::boolean, true), coalesce((p->>'sort_order')::int, 100),
      nullif(btrim(p->>'admin_note'), ''), v_chapter, nullif(p->>'cover_path', ''), auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.social_communities set
      name = btrim(p->>'name'), platform = v_platform, platform_name = nullif(btrim(p->>'platform_name'), ''), kind = p->>'kind',
      account_id = nullif(btrim(p->>'account_id'), ''), url = v_url, description = nullif(btrim(p->>'description'), ''),
      logo_path = case when p ? 'logo_path' then nullif(p->>'logo_path', '') else logo_path end,
      cover_path = case when p ? 'cover_path' then nullif(p->>'cover_path', '') else cover_path end,
      chapter_id = case when p ? 'chapter_id' then v_chapter else chapter_id end,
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

-- Admin list: as in 0054 (latest and previous APPROVED counts), plus chapter, cover and counts waiting for approval.
-- The columns change, so the function is dropped and made again (same name, same rights).
drop function if exists public.community_admin_list();
create function public.community_admin_list()
returns table (id uuid, name text, platform text, platform_name text, kind text, account_id text, url text, description text,
  logo_path text, brand text, category text, scope text, region text, province text, city text, metric text, cta_label text,
  status text, public_ok boolean, featured boolean, show_home boolean, show_impact boolean, in_total boolean, sort_order int,
  admin_note text, created_at timestamptz, updated_at timestamptz, archived_at timestamptz,
  count bigint, approximate boolean, observed_at timestamptz, verified_at timestamptz, previous_count bigint, counts_saved bigint,
  chapter_id uuid, chapter_name text, cover_path text, pending_counts bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.community_guard();
  return query
  select c.id, c.name, c.platform, c.platform_name, c.kind, c.account_id, c.url, c.description, c.logo_path, c.brand, c.category,
         c.scope, c.region, c.province, c.city, c.metric, c.cta_label, c.status, c.public_ok, c.featured, c.show_home,
         c.show_impact, c.in_total, c.sort_order, c.admin_note, c.created_at, c.updated_at, c.archived_at,
         l.count, l.approximate, l.observed_at, l.verified_at, p.count,
         (select count(*) from public.social_community_counts n where n.community_id = c.id and n.review_status = 'approved'),
         c.chapter_id, ch.name, c.cover_path,
         (select count(*) from public.social_community_counts n where n.community_id = c.id and n.review_status = 'pending')
    from public.social_communities c
    left join public.chapters ch on ch.id = c.chapter_id
    left join lateral (select k.count, k.approximate, k.observed_at, k.verified_at from public.social_community_counts k
                        where k.community_id = c.id and k.review_status = 'approved' order by k.observed_at desc, k.id desc limit 1) l on true
    left join lateral (select k.count from public.social_community_counts k
                        where k.community_id = c.id and k.review_status = 'approved' order by k.observed_at desc, k.id desc offset 1 limit 1) p on true
   order by c.status = 'archived', c.sort_order, lower(c.name);
end $$;
revoke all on function public.community_admin_list() from public, anon;
grant execute on function public.community_admin_list() to authenticated;

-- One community's count history, newest first, with the review mark. Admins: any community. Chapter leaders: their own
-- chapter's communities. "change" compares approved counts only.
drop function if exists public.community_history(uuid);
create function public.community_history(p_id uuid)
returns table (id bigint, count bigint, change bigint, approximate boolean, observed_at timestamptz, verified_at timestamptz,
  method text, evidence_path text, note text, entered_by_name text, review_status text, reviewed_at timestamptz,
  reviewed_by_name text, review_note text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.social_communities c where c.id = p_id and public.community_area_ok(c.chapter_id)) then
    raise exception 'not_allowed';
  end if;
  return query
  select k.id, k.count,
         case when k.review_status = 'approved' then k.count - lag(k.count) over (partition by k.review_status = 'approved' order by k.observed_at, k.id) end,
         k.approximate, k.observed_at, k.verified_at, k.method, k.evidence_path, k.note, pr.full_name,
         k.review_status, k.reviewed_at, rv.full_name, k.review_note
    from public.social_community_counts k
    left join public.profiles pr on pr.id = k.entered_by
    left join public.profiles rv on rv.id = k.reviewed_by
   where k.community_id = p_id
   order by k.observed_at desc, k.id desc;
end $$;
revoke all on function public.community_history(uuid) from public, anon;
grant execute on function public.community_history(uuid) to authenticated;

-- "Waiting for approval": every pending count, oldest first, with the community's current approved count. Admins only.
create or replace function public.community_pending_counts()
returns table (id bigint, community_id uuid, community_name text, platform text, kind text, url text, metric text,
  chapter_name text, count bigint, current_count bigint, approximate boolean, observed_at timestamptz, created_at timestamptz,
  method text, evidence_path text, note text, entered_by_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.community_guard();
  return query
  select k.id, c.id, c.name, c.platform, c.kind, c.url, k.metric, ch.name, k.count, l.count, k.approximate, k.observed_at,
         k.created_at, k.method, k.evidence_path, k.note, pr.full_name
    from public.social_community_counts k
    join public.social_communities c on c.id = k.community_id
    left join public.chapters ch on ch.id = c.chapter_id
    left join public.profiles pr on pr.id = k.entered_by
    left join lateral (select a.count from public.social_community_counts a where a.community_id = c.id and a.review_status = 'approved'
                        order by a.observed_at desc, a.id desc limit 1) l on true
   where k.review_status = 'pending'
   order by k.created_at, k.id
   limit 500;
end $$;
revoke all on function public.community_pending_counts() from public, anon;
grant execute on function public.community_pending_counts() to authenticated;

-- Approve or reject pending counts (one or many, all or nothing). Admins only. Returns how many were decided.
create or replace function public.community_review_counts(p_ids bigint[], p_decision text, p_note text default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.community_guard();
  if p_decision not in ('approved', 'rejected') or p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 500 then
    raise exception 'bad_input';
  end if;
  if exists (select 1 from unnest(p_ids) i where not exists (select 1 from public.social_community_counts k where k.id = i and k.review_status = 'pending')) then
    raise exception 'already_decided';
  end if;
  update public.social_community_counts set review_status = p_decision, reviewed_by = auth.uid(), reviewed_at = now(),
         review_note = nullif(btrim(left(p_note, 300)), '')
   where id = any (p_ids) and review_status = 'pending';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.community_review_counts(bigint[], text, text) from public, anon;
grant execute on function public.community_review_counts(bigint[], text, text) to authenticated;


-- 4. Chapter leaders: "My area's communities".
-- The communities of the caller's own chapter(s) (admins: all with a chapter), not archived, with the latest approved
-- count and the latest count still waiting.
create or replace function public.community_area_list()
returns table (id uuid, name text, platform text, platform_name text, kind text, account_id text, url text, description text,
  category text, scope text, region text, province text, city text, metric text, status text, public_ok boolean,
  chapter_id uuid, chapter_name text, logo_path text, cover_path text, count bigint, approximate boolean, verified_at timestamptz,
  pending_count bigint, pending_at timestamptz, last_rejected_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() and not exists (select 1 from public.my_chapter_ids()) then raise exception 'not_allowed'; end if;
  return query
  select c.id, c.name, c.platform, c.platform_name, c.kind, c.account_id, c.url, c.description, c.category, c.scope, c.region,
         c.province, c.city, c.metric, c.status, c.public_ok, c.chapter_id, ch.name, c.logo_path, c.cover_path,
         l.count, l.approximate, l.verified_at, w.count, w.created_at,
         (select max(r.reviewed_at) from public.social_community_counts r where r.community_id = c.id and r.review_status = 'rejected')
    from public.social_communities c
    join public.chapters ch on ch.id = c.chapter_id
    left join lateral (select k.count, k.approximate, k.verified_at from public.social_community_counts k
                        where k.community_id = c.id and k.review_status = 'approved' order by k.observed_at desc, k.id desc limit 1) l on true
    left join lateral (select k.count, k.created_at from public.social_community_counts k
                        where k.community_id = c.id and k.review_status = 'pending' order by k.created_at desc, k.id desc limit 1) w on true
   where c.status <> 'archived' and public.community_area_ok(c.chapter_id)
   order by ch.name, c.status = 'draft', lower(c.name);
end $$;
revoke all on function public.community_area_list() from public, anon;
grant execute on function public.community_area_list() to authenticated;

-- Add a community for the caller's chapter (always a hidden Draft), or edit one of their chapter's DRAFTS. Once an admin
-- makes it Active, only an admin can change its details. Never touches display settings, status, logo, cover or notes.
create or replace function public.community_area_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_url text := btrim(p->>'url'); v_platform text := p->>'platform'; v_chapter uuid; v_old public.social_communities%rowtype;
begin
  begin v_chapter := nullif(p->>'chapter_id', '')::uuid; exception when others then raise exception 'bad_chapter'; end;
  if v_chapter is null or not exists (select 1 from public.chapters where id = v_chapter) then raise exception 'bad_chapter'; end if;
  if not public.community_area_ok(v_chapter) then raise exception 'not_allowed'; end if;
  if p_id is not null then
    select * into v_old from public.social_communities where id = p_id for update;
    if v_old.id is null then raise exception 'not_found'; end if;
    if not public.community_area_ok(v_old.chapter_id) then raise exception 'not_allowed'; end if;
    if v_old.status <> 'draft' then raise exception 'not_draft'; end if;
  end if;
  if v_url is null or not public.social_url_ok(v_platform, v_url) then raise exception 'bad_url'; end if;
  if exists (select 1 from public.social_communities c where c.url_key = public.social_url_key(v_url) and c.id is distinct from p_id) then
    raise exception 'duplicate_url';
  end if;
  if nullif(btrim(p->>'account_id'), '') is not null and exists (select 1 from public.social_communities c
       where c.platform = v_platform and lower(c.account_id) = lower(btrim(p->>'account_id')) and c.id is distinct from p_id) then
    raise exception 'duplicate_account';
  end if;
  if p_id is null then
    insert into public.social_communities (name, platform, platform_name, kind, account_id, url, description, category, scope,
      region, province, city, metric, status, public_ok, chapter_id, admin_note, created_by, updated_by)
    values (btrim(p->>'name'), v_platform, nullif(btrim(p->>'platform_name'), ''), p->>'kind', nullif(btrim(p->>'account_id'), ''),
      v_url, nullif(btrim(p->>'description'), ''), nullif(btrim(p->>'category'), ''), coalesce(nullif(p->>'scope', ''), 'national'),
      nullif(btrim(p->>'region'), ''), nullif(btrim(p->>'province'), ''), nullif(btrim(p->>'city'), ''), p->>'metric',
      'draft', false, v_chapter, 'Added by a chapter leader. Check it, then make it Active and approve it for public display.',
      auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.social_communities set
      name = btrim(p->>'name'), platform = v_platform, platform_name = nullif(btrim(p->>'platform_name'), ''), kind = p->>'kind',
      account_id = nullif(btrim(p->>'account_id'), ''), url = v_url, description = nullif(btrim(p->>'description'), ''),
      category = nullif(btrim(p->>'category'), ''), scope = coalesce(nullif(p->>'scope', ''), 'national'),
      region = nullif(btrim(p->>'region'), ''), province = nullif(btrim(p->>'province'), ''), city = nullif(btrim(p->>'city'), ''),
      metric = p->>'metric', chapter_id = v_chapter, updated_by = auth.uid()
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.community_area_save(uuid, jsonb) from public, anon;
grant execute on function public.community_area_save(uuid, jsonb) to authenticated;

-- Counts from "My area's communities" (one or many, all or nothing). A chapter leader's counts are saved as PENDING and
-- don't count until an admin approves them; an admin's are approved at once. Same rows and checks as
-- community_record_counts (0054).
create or replace function public.community_area_record_counts(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; c public.social_communities%rowtype; n int := 0; v_count bigint; v_obs timestamptz;
        v_status text := case when public.is_admin() then 'approved' else 'pending' end;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 500 then raise exception 'bad_input'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin select * into c from public.social_communities where id = (r->>'id')::uuid for update;
    exception when others then raise exception 'not_found'; end;
    if c.id is null then raise exception 'not_found'; end if;
    if not public.community_area_ok(c.chapter_id) then raise exception 'not_allowed'; end if;
    if c.status = 'archived' then raise exception 'archived'; end if;
    begin v_count := (r->>'count')::bigint; exception when others then raise exception 'bad_count'; end;
    if v_count is null or v_count < 0 or v_count > 999999999 then raise exception 'bad_count'; end if;
    v_obs := coalesce(nullif(r->>'observed_at', '')::timestamptz, now());
    if v_obs > now() + interval '1 hour' then raise exception 'future_date'; end if;
    insert into public.social_community_counts (community_id, metric, count, approximate, observed_at, method, evidence_path, note,
      entered_by, review_status, reviewed_by, reviewed_at)
    values (c.id, c.metric, v_count, coalesce((r->>'approximate')::boolean, false), v_obs,
            coalesce(nullif(r->>'method', ''), 'manual_check'), nullif(r->>'evidence_path', ''), nullif(btrim(r->>'note'), ''),
            auth.uid(), v_status, case when v_status = 'approved' then auth.uid() end, case when v_status = 'approved' then now() end);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.community_area_record_counts(jsonb) from public, anon;
grant execute on function public.community_area_record_counts(jsonb) to authenticated;


-- 5. THE total: as in 0054, with approved counts only, and cover_path in the public list.
create or replace function public.community_reach_summary() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare fresh int; stale int; members bigint; out jsonb;
begin
  select coalesce((value->>'fresh_days')::int, 14), coalesce((value->>'stale_days')::int, 45)
    into fresh, stale from public.settings where key = 'community_reach';
  fresh := coalesce(fresh, 14); stale := greatest(coalesce(stale, 45), fresh);
  select count(*) into members from public.profiles p join auth.users u on u.id = p.id where u.email_confirmed_at is not null;

  with latest as (
    select distinct on (k.community_id) k.community_id, k.count, k.approximate, k.observed_at, k.verified_at
      from public.social_community_counts k where k.review_status = 'approved'
     order by k.community_id, k.observed_at desc, k.id desc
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
        'cover_path', cover_path,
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


-- Checks to run after applying (each should return the value shown):
--   a. select count(*) from information_schema.columns where table_schema = 'public'
--        and ((table_name = 'social_communities' and column_name in ('chapter_id', 'cover_path'))
--          or (table_name = 'social_community_counts' and column_name in ('review_status', 'reviewed_by', 'reviewed_at', 'review_note')));  -- 6
--   b. select count(*) filter (where review_status <> 'approved') from public.social_community_counts;            -- 0
--   c. select count(*) filter (where chapter_id is not null or cover_path is not null) from public.social_communities; -- 0
--   d. select has_function_privilege('anon', 'public.community_area_list()', 'execute'),
--             has_function_privilege('anon', 'public.community_review_counts(bigint[],text,text)', 'execute'),
--             has_function_privilege('authenticated', 'public.community_reach_summary()', 'execute');           -- false, false, false
--   e. select (public.community_reach_summary()->>'reach_total')::bigint;                                       -- same as before applying
--   f. select bool_and(relrowsecurity) from pg_class where oid in ('public.social_communities'::regclass,
--        'public.social_community_counts'::regclass);                                                           -- true
