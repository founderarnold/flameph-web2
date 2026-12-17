-- 0055 FLAME PH Community Reach, Phase 3: click counts (owner GO 17 Dec 2026).
-- Additive only. One new table and three new functions. Nothing existing is changed or removed.
--
--   1. social_community_clicks_daily: NUMBERS ONLY. One row per community, page and Manila day, with how many people
--      pressed Join / Follow / Subscribe and how many copied the link. No names, emails, internet addresses, device IDs
--      or cookies are kept.
--   2. community_click_record(): the website's server counts one press. Server key only. It counts only for a
--      community that is shown on the website (Active and approved for public display), on a known page. The same
--      person counts once per community, page, button and day, using the duplicate guard from 0046 (ad_metric_seen:
--      a one-way code made by the website's server, deleted after 2 days by the existing hourly ad_metric_purge()).
--   3. community_click_report(p_days): admins only. Totals per community for the last 7 or 30 Manila days.
--
-- REUSED: ad_metric_seen + ad_metric_purge (0046), community_guard() (0054, admins only), social_communities (0054).
-- Row level security on, with no grants to visitors or members. Undo: supabase/rollback/0055_community_clicks_undo.sql.
-- Tests (local copy only): supabase/tests/0055-database-tests.sql. Apply inside begin/commit like 0045-0054.

create table if not exists public.social_community_clicks_daily (
  community_id uuid not null references public.social_communities (id) on delete restrict,
  place text not null check (place in ('home', 'impact')),
  day date not null,
  joins int not null default 0 check (joins >= 0),
  copies int not null default 0 check (copies >= 0),
  primary key (community_id, place, day)
);
create index if not exists social_community_clicks_daily_day on public.social_community_clicks_daily (day);
alter table public.social_community_clicks_daily enable row level security;
revoke all on public.social_community_clicks_daily from anon, authenticated;

-- Count one press. p_kind 'join' (Join / Follow / Subscribe) or 'copy' (Copy Link, only after a real copy).
create or replace function public.community_click_record(p_community uuid, p_place text, p_kind text, p_fingerprint text)
returns boolean language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Manila')::date; fresh int;
begin
  if p_kind not in ('join', 'copy') or p_place not in ('home', 'impact')
     or p_fingerprint is null or char_length(p_fingerprint) not between 16 and 128 then raise exception 'bad_input'; end if;
  if not exists (select 1 from public.social_communities c where c.id = p_community and c.status = 'active' and c.public_ok) then
    return false;
  end if;
  insert into public.ad_metric_seen (fingerprint, seen_on) values (p_fingerprint, today) on conflict do nothing;
  get diagnostics fresh = row_count;
  if fresh = 0 then return false; end if;
  insert into public.social_community_clicks_daily (community_id, place, day, joins, copies)
  values (p_community, p_place, today, (p_kind = 'join')::int, (p_kind = 'copy')::int)
  on conflict (community_id, place, day) do update set
    joins = social_community_clicks_daily.joins + excluded.joins,
    copies = social_community_clicks_daily.copies + excluded.copies;
  return true;
end $$;
revoke all on function public.community_click_record(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.community_click_record(uuid, text, text, text) to service_role;

-- Admin report: totals per community for the last p_days Manila days (today included). Numbers only.
create or replace function public.community_click_report(p_days int)
returns table (community_id uuid, name text, platform text, kind text, joins bigint, copies bigint, home bigint, impact bigint)
language plpgsql stable security definer set search_path = public as $$
declare since date;
begin
  perform public.community_guard();
  if p_days is null or p_days not between 1 and 400 then raise exception 'bad_input'; end if;
  since := (now() at time zone 'Asia/Manila')::date - (p_days - 1);
  return query
    select c.id, c.name, c.platform, c.kind, sum(d.joins)::bigint, sum(d.copies)::bigint,
           sum(d.joins + d.copies) filter (where d.place = 'home')::bigint,
           sum(d.joins + d.copies) filter (where d.place = 'impact')::bigint
      from public.social_community_clicks_daily d
      join public.social_communities c on c.id = d.community_id
     where d.day >= since
     group by c.id, c.name, c.platform, c.kind
     order by sum(d.joins + d.copies) desc, lower(c.name)
     limit 500;
end $$;
revoke all on function public.community_click_report(int) from public, anon;
grant execute on function public.community_click_report(int) to authenticated;

-- Checks to run after applying (each should return the value shown):
--   a. select count(*) from information_schema.tables where table_schema = 'public'
--        and table_name = 'social_community_clicks_daily';                                                   -- 1
--   b. select relrowsecurity from pg_class where oid = 'public.social_community_clicks_daily'::regclass;     -- true
--   c. select count(*) from public.social_community_clicks_daily;                                            -- 0
--   d. select has_function_privilege('anon', 'public.community_click_record(uuid,text,text,text)', 'execute'),
--             has_function_privilege('authenticated', 'public.community_click_record(uuid,text,text,text)', 'execute'),
--             has_function_privilege('anon', 'public.community_click_report(integer)', 'execute');         -- false, false, false
--   e. select count(*) from public.social_communities;                                                       -- unchanged (33)
