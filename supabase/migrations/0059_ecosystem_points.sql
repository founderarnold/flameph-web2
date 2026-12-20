-- 0059: reward points for NegosyoDepot activity, in the one FLAME PH points balance (owner request, Step 11, 20 Dec 2026).
--
-- Why: FLAME PH stays the only points balance in the ecosystem. NegosyoDepot reports what a member did there (a first
-- listing approved, a quick answer to a quote request, a deal both sides confirmed). Its server sends each event once,
-- signed, to /api/ecosystem/point-events with its own id for the event (idempotency key). FLAME PH decides the points,
-- applies the caps, and adds them to member_points(). If NegosyoDepot later reports the event voided, its points drop
-- out of the balance automatically (member_points is computed, nothing is subtracted by hand).
--
-- Additive only. No row is deleted and no existing value is changed.
--   1. ecosystem_point_events: one row per event a site reported. Members read their own rows; only the server writes.
--   2. ecosystem_point_event(): records one event with its points or 'capped'. Rules (same as src/lib/ecosystem-points.ts):
--        first_listing_approved 30 (once per member), profile_complete 15 (once), quote_answered_fast 5 (10 a month),
--        deal_confirmed 20, deal_review 10, and 50 to the member who invited them when an invited friend's first listing
--        is approved (once per friend; FLAME PH adds it, the site never sends it).
--        Caps per member and site: 100 points a day and 400 a month (Philippine time).
--      ecosystem_point_void(): marks an event voided (and the invite bonus it caused).
--   3. member_points(): the same as 0022, plus counted site events. Its body moves to member_points_raw(uid), which
--      only the server key can call, so the site endpoint can read a balance without signing in as the member.
--   4. ecosystem_access_log: purposes 'point_event' and 'points_check'.
--   5. settings 'ecosystem': a "points" switch, ON unless the row already says otherwise.
--
-- Undo: supabase/rollback/0059_ecosystem_points_undo.sql. Tests (local copy only): supabase/tests/0059-database-tests.sql.

begin;

-- 1. Events from other FLAME PH sites.
create table if not exists public.ecosystem_point_events (
  id bigint generated always as identity primary key,
  client text not null check (client in ('negosyodepot')),
  idem_key text not null check (idem_key ~ '^[A-Za-z0-9:_-]{8,120}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('first_listing_approved', 'profile_complete', 'quote_answered_fast',
                                                  'deal_confirmed', 'deal_review', 'referral_first_listing')),
  source_id text not null check (source_id ~ '^[A-Za-z0-9:_-]{1,100}$'),
  points int not null default 0 check (points between 0 and 100),
  status text not null default 'counted' check (status in ('counted', 'capped', 'voided')),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  unique (client, idem_key),
  check ((status = 'counted') = (points > 0) or status = 'voided')
);
create index if not exists ecosystem_point_events_user on public.ecosystem_point_events (user_id, client, created_at desc);

alter table public.ecosystem_point_events enable row level security;
drop policy if exists ecosystem_point_events_own on public.ecosystem_point_events;
create policy ecosystem_point_events_own on public.ecosystem_point_events for select
  using (user_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.ecosystem_point_events from anon, authenticated;
grant select on public.ecosystem_point_events to authenticated;

-- 2. Recording and voiding. Server key only.
create or replace function public.ecosystem_point_award(p_client text, p_key text, p_user uuid, p_type text, p_source text)
returns table (result text, points int)
language plpgsql security definer set search_path = public as $$
declare
  w int := case p_type when 'first_listing_approved' then 30 when 'profile_complete' then 15 when 'quote_answered_fast' then 5
                       when 'deal_confirmed' then 20 when 'deal_review' then 10 when 'referral_first_listing' then 50 end;
  d0 timestamptz := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  m0 timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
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
  if p_type in ('first_listing_approved', 'profile_complete') and exists (select 1 from public.ecosystem_point_events e
       where e.user_id = p_user and e.client = p_client and e.event_type = p_type and e.status = 'counted') then
    st := 'capped';
  elsif p_type = 'quote_answered_fast' and (select count(*) from public.ecosystem_point_events e where e.user_id = p_user
       and e.client = p_client and e.event_type = p_type and e.status = 'counted' and e.created_at >= m0) >= 10 then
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

create or replace function public.ecosystem_point_event(p_client text, p_key text, p_user uuid, p_type text, p_source text)
returns table (result text, points int)
language plpgsql security definer set search_path = public as $$
declare
  r record;
  inviter uuid;
begin
  -- The invite bonus is FLAME PH's to give: a site can't send it.
  if p_type = 'referral_first_listing' then return query select 'invalid'::text, 0; return; end if;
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

create or replace function public.ecosystem_point_void(p_client text, p_key text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v public.ecosystem_point_events;
begin
  update public.ecosystem_point_events e set status = 'voided', voided_at = now()
  where e.client = p_client and e.idem_key = p_key and e.status <> 'voided'
  returning * into v;
  if not found then
    return case when exists (select 1 from public.ecosystem_point_events e where e.client = p_client and e.idem_key = p_key) then 'already' else 'missing' end;
  end if;
  -- A first listing that no longer counts takes the invite bonus it caused with it.
  if v.event_type = 'first_listing_approved' then
    update public.ecosystem_point_events e set status = 'voided', voided_at = now()
    where e.client = p_client and e.idem_key = 'invite:' || v.user_id::text and e.status <> 'voided'
      and not exists (select 1 from public.ecosystem_point_events o where o.client = p_client and o.user_id = v.user_id
                      and o.event_type = 'first_listing_approved' and o.status = 'counted');
  end if;
  return 'voided';
end; $$;

revoke all on function public.ecosystem_point_award(text, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.ecosystem_point_event(text, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.ecosystem_point_void(text, text) from public, anon, authenticated;
grant execute on function public.ecosystem_point_event(text, text, uuid, text, text) to service_role;
grant execute on function public.ecosystem_point_void(text, text) to service_role;

-- 3. Points: 0022's rules plus counted site events. Same answer for members as before.
create or replace function public.member_points_raw(uid uuid) returns table (earned bigint, spent bigint, balance bigint)
language sql stable security definer set search_path = public as $$
  with e as (
    select
      (select count(*) from public.profiles p join auth.users u on u.id = p.id where p.referred_by = uid and u.email_confirmed_at is not null) * 50
    + (select count(*) from public.business_reviews where user_id = uid) * 10
    + (select count(*) from public.event_registrations where user_id = uid) * 20
    + (select count(*) from public.member_milestones where user_id = uid) * 15
    + (select count(*) from public.deal_participants where user_id = uid) * 10
    + coalesce((select r.counted from public.member_reputation(uid) r), 0) * 20
    + coalesce((select sum(x.points) from public.ecosystem_point_events x where x.user_id = uid and x.status = 'counted'), 0) as earned
  ), s as (
    select coalesce(sum(points),0) as spent from public.reward_redemptions where user_id = uid and status <> 'cancelled'
  )
  select e.earned::bigint, s.spent::bigint, (e.earned - s.spent)::bigint from e, s;
$$;
revoke all on function public.member_points_raw(uuid) from public, anon, authenticated;
grant execute on function public.member_points_raw(uuid) to service_role;

create or replace function public.member_points(uid uuid default auth.uid()) returns table (earned bigint, spent bigint, balance bigint)
language sql stable security definer set search_path = public as $$
  select r.earned, r.spent, r.balance from public.member_points_raw(uid) r
  where uid = auth.uid() or public.is_admin();
$$;
grant execute on function public.member_points(uuid) to authenticated;

-- 4. Audit log purposes.
alter table public.ecosystem_access_log drop constraint if exists ecosystem_access_log_purpose_check;
alter table public.ecosystem_access_log add constraint ecosystem_access_log_purpose_check
  check (purpose in ('sign_in', 'sign_in_to_hub', 'badge_check', 'session_check', 'logout_notice', 'consent_off_notice',
                     'switch_change', 'business_share', 'site_alert', 'point_event', 'points_check'));

-- 5. Off switch, ON by default. An existing "points" value is kept.
update public.settings set value = jsonb_build_object('points', true) || coalesce(value, '{}'::jsonb)
where key = 'ecosystem' and not (coalesce(value, '{}'::jsonb) ? 'points');

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.ecosystem_point_events'::regclass;                -- true
--   b. select has_function_privilege('authenticated', 'public.ecosystem_point_event(text,text,uuid,text,text)', 'execute'); -- false
--   c. select has_function_privilege('authenticated', 'public.member_points_raw(uuid)', 'execute');             -- false
--   d. select pg_get_constraintdef(oid) like '%point_event%' from pg_constraint where conname = 'ecosystem_access_log_purpose_check'; -- true
--   e. select value ->> 'points' from public.settings where key = 'ecosystem';                                  -- true
