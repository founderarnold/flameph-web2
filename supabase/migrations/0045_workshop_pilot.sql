-- Workshop Pilot (owner GO 10 Dec 2026). Additive only: new tables, new optional columns, new functions, and tighter
-- chapter-leader rules on events, chapters and event registrations. No existing row is changed or deleted.
-- Take a backup before applying. Undo: supabase/rollback/0045_workshop_pilot_undo.sql.
--
-- Owner decisions (10 Dec 2026):
--   * A signup is "verified" when the FLAME PH account is in good standing: active (not suspended or closed) and the
--     email is confirmed. No extra step.
--   * Coordinators are the existing admin (and super_admin) and chapter_leader roles. A chapter leader sees and acts only
--     on the cities of their own chapter. No new role.
--   * Notices: from 15 verified signups in a city a coordinator may send one by hand; when a city passes 25 the members
--     signed up there are told automatically (and coordinators are asked to review). A workshop is never opened
--     automatically: a coordinator always sets the date, venue, session and seats.
--   * Chapter leaders may edit only their own chapter's events (and see only their registrations).
--
--   1. Settings row workshop_pilot (off by default; thresholds 25 and 15; pilot regions NCR, III, IV-A).
--   2. events: program_key, city_code (official PSGC city/municipality), session (am, pm, whole_day).
--      chapters: city_code. event_registrations: status (confirmed, waitlisted, cancelled), via, waitlisted_at.
--   3. Helpers: workshop_settings(), workshop_member_verified(), my_chapter_ids(), workshop_covers().
--   4. Chapter leaders: own chapter only on events, chapters and event_registrations (replaces the old "any staff" rule).
--   5. workshop_interest: "I want to attend", one row per member, program and city.
--   6. workshop_notices: every notice sent (manual, automatic at 25, session open), so nothing is sent twice.
--   7. Functions for members (save / withdraw interest, take / cancel a seat), the public (counts only, no names) and
--      coordinators (demand per city, notify, open a session). Recipient lists are for the server only.
--   8. Notification settings: a "Workshops and events" type (push and email on by default).

-- ---------------------------------------------------------------------------
-- 1. Pilot switch and numbers. Public (the page reads "enabled"); only admins change it (settings_admin policy).
-- ---------------------------------------------------------------------------
insert into public.settings (key, value, is_public)
values ('workshop_pilot', jsonb_build_object(
  'enabled', false, 'review_threshold', 25, 'manual_min', 15,
  'regions', jsonb_build_array('1300000000', '0300000000', '0400000000'),
  'program_name', 'Sugpuin ang Kahirapan Through Entrepreneurship and Artificial Intelligence Workshop'), true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 2. New optional columns. Existing rows keep null / their current meaning.
-- ---------------------------------------------------------------------------
alter table public.events add column if not exists program_key text;
alter table public.events add column if not exists city_code text references public.ph_cities(code);
alter table public.events add column if not exists session text;
do $$ begin
  alter table public.events add constraint events_program_key_check check (program_key is null or program_key ~ '^[a-z0-9-]{2,40}$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.events add constraint events_session_check check (session is null or session in ('am', 'pm', 'whole_day'));
exception when duplicate_object then null; end $$;
create index if not exists events_program_city on public.events (program_key, city_code, starts_at) where program_key is not null;

alter table public.chapters add column if not exists city_code text references public.ph_cities(code);

-- Every existing registration is a confirmed seat, as it was shown before.
alter table public.event_registrations add column if not exists status text not null default 'confirmed';
alter table public.event_registrations add column if not exists via text;
alter table public.event_registrations add column if not exists waitlisted_at timestamptz;
alter table public.event_registrations add column if not exists updated_at timestamptz;
do $$ begin
  alter table public.event_registrations add constraint event_registrations_status_check check (status in ('confirmed', 'waitlisted', 'cancelled'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.event_registrations add constraint event_registrations_via_check check (via is null or via = 'member');
exception when duplicate_object then null; end $$;
-- One live seat or waitlist place per member and event (new member registrations; older form rows are not touched).
create unique index if not exists event_registrations_one_live on public.event_registrations (event_id, user_id)
  where via = 'member' and status <> 'cancelled';
create index if not exists event_registrations_waitlist on public.event_registrations (event_id, waitlisted_at) where status = 'waitlisted';

-- ---------------------------------------------------------------------------
-- 3. Helpers
-- ---------------------------------------------------------------------------
create or replace function public.workshop_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('enabled', false, 'review_threshold', 25, 'manual_min', 15,
           'regions', jsonb_build_array('1300000000', '0300000000', '0400000000'))
         || coalesce((select s.value from public.settings s where s.key = 'workshop_pilot'), '{}'::jsonb);
$$;
revoke all on function public.workshop_settings() from public;
grant execute on function public.workshop_settings() to anon, authenticated, service_role;

-- Good standing: active account and a confirmed email (the profile mark, or Supabase's own confirmation time).
create or replace function public.workshop_member_verified(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = uid and p.status = 'active' and (p.email_verified_at is not null or u.email_confirmed_at is not null));
$$;
revoke all on function public.workshop_member_verified(uuid) from public, anon, authenticated;
grant execute on function public.workshop_member_verified(uuid) to service_role;

create or replace function public.my_chapter_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select r.chapter_id from public.roles r where r.user_id = auth.uid() and r.role = 'chapter_leader' and r.chapter_id is not null;
$$;
-- Visitors need it too: the events and chapters rules below call it for every reader (it returns nothing for them).
revoke all on function public.my_chapter_ids() from public;
grant execute on function public.my_chapter_ids() to anon, authenticated;

-- Admins cover every city. A chapter leader covers the city set on their chapter (chapters.city_code) or, when the
-- chapter has no city yet, every city in the chapter's province (by name, as the province chapters store it).
create or replace function public.workshop_covers(p_city text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.roles r join public.chapters ch on ch.id = r.chapter_id
    join public.ph_cities c on c.code = p_city
    where r.user_id = auth.uid() and r.role = 'chapter_leader'
      and (ch.city_code = c.code
           or (ch.city_code is null and nullif(btrim(ch.city), '') is null and ch.province is not null
               and lower(btrim(ch.province)) = lower(c.province))));
$$;
revoke all on function public.workshop_covers(text) from public, anon;
grant execute on function public.workshop_covers(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Chapter leaders: own chapter only. Admins, the founder and editors keep full access as before.
--    (The admin console uses the server key and checks the same rule in src/app/admin/actions.ts.)
-- ---------------------------------------------------------------------------
drop policy if exists events_staff_all on public.events;
drop policy if exists events_editors_all on public.events;
create policy events_editors_all on public.events for all
  using (public.has_role(array['super_admin','admin','editor'])) with check (public.has_role(array['super_admin','admin','editor']));
-- Chapter leaders read, add and change their own chapter's events; deleting stays with admins and editors.
drop policy if exists events_chapter_leader on public.events;
drop policy if exists events_leader_read on public.events;
create policy events_leader_read on public.events for select using (chapter_id in (select public.my_chapter_ids()));
drop policy if exists events_leader_insert on public.events;
create policy events_leader_insert on public.events for insert with check (chapter_id in (select public.my_chapter_ids()));
drop policy if exists events_leader_update on public.events;
create policy events_leader_update on public.events for update
  using (chapter_id in (select public.my_chapter_ids())) with check (chapter_id in (select public.my_chapter_ids()));

drop policy if exists chapters_staff_all on public.chapters;
drop policy if exists chapters_editors_all on public.chapters;
create policy chapters_editors_all on public.chapters for all
  using (public.has_role(array['super_admin','admin','editor'])) with check (public.has_role(array['super_admin','admin','editor']));
drop policy if exists chapters_leader_read on public.chapters;
create policy chapters_leader_read on public.chapters for select using (id in (select public.my_chapter_ids()));
drop policy if exists chapters_leader_update on public.chapters;
create policy chapters_leader_update on public.chapters for update
  using (id in (select public.my_chapter_ids())) with check (id in (select public.my_chapter_ids()));

-- A chapter leader may update their chapter's page, but not move it: its region, province, city and city code decide
-- which cities they coordinate, so only admins and editors change those.
-- (Not security definer: it must see who is really making the change.)
create or replace function public.chapters_guard_location() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user not in ('postgres', 'service_role', 'supabase_admin') and not public.has_role(array['super_admin','admin','editor'])
     and (new.region is distinct from old.region or new.province is distinct from old.province
          or new.city is distinct from old.city or new.city_code is distinct from old.city_code) then
    raise exception 'location_locked';
  end if;
  return new;
end $$;
drop trigger if exists chapters_guard_location on public.chapters;
create trigger chapters_guard_location before update on public.chapters for each row execute function public.chapters_guard_location();

drop policy if exists regs_self on public.event_registrations;
create policy regs_self on public.event_registrations for select using (
  user_id = auth.uid() or public.has_role(array['super_admin','admin','editor'])
  or event_id in (select e.id from public.events e where e.chapter_id in (select public.my_chapter_ids())));
drop policy if exists regs_staff on public.event_registrations;
create policy regs_staff on public.event_registrations for update using (
  public.has_role(array['super_admin','admin','editor'])
  or event_id in (select e.id from public.events e where e.chapter_id in (select public.my_chapter_ids())));

-- ---------------------------------------------------------------------------
-- 5. "I want to attend". Members read their own rows; every write goes through the functions below.
-- ---------------------------------------------------------------------------
create table if not exists public.workshop_interest (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  program_key text not null default 'sugpuin-ai' check (program_key ~ '^[a-z0-9-]{2,40}$'),
  city_code text not null references public.ph_cities(code),
  session_pref text not null check (session_pref in ('am', 'pm', 'either')),
  preferred_date date,
  venue_pref text check (venue_pref is null or char_length(venue_pref) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  unique (user_id, program_key, city_code)
);
create index if not exists workshop_interest_city on public.workshop_interest (program_key, city_code) where withdrawn_at is null;
alter table public.workshop_interest enable row level security;
revoke all on public.workshop_interest from anon, authenticated;
grant select on public.workshop_interest to authenticated;
drop policy if exists workshop_interest_own on public.workshop_interest;
create policy workshop_interest_own on public.workshop_interest for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 6. Notices sent. Nobody reads this table directly; coordinators see it through workshop_demand().
-- ---------------------------------------------------------------------------
create table if not exists public.workshop_notices (
  id bigserial primary key,
  program_key text not null,
  city_code text not null references public.ph_cities(code),
  kind text not null check (kind in ('manual', 'auto', 'session')),
  event_id uuid references public.events(id) on delete set null,
  sent_by uuid references auth.users(id) on delete set null,
  signups_at_send int not null,
  recipients int,
  created_at timestamptz not null default now()
);
-- The automatic notice goes once per city and program; a session notice once per session.
create unique index if not exists workshop_notices_auto_once on public.workshop_notices (program_key, city_code) where kind = 'auto';
create unique index if not exists workshop_notices_session_once on public.workshop_notices (event_id) where kind = 'session';
create index if not exists workshop_notices_city on public.workshop_notices (program_key, city_code, created_at desc);
alter table public.workshop_notices enable row level security;
revoke all on public.workshop_notices from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Functions
-- ---------------------------------------------------------------------------
-- Verified signups in one city (the number the public sees).
create or replace function public.workshop_city_count(p_program text, p_city text) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.workshop_interest w
  join public.profiles p on p.id = w.user_id join auth.users u on u.id = w.user_id
  where w.program_key = p_program and w.city_code = p_city and w.withdrawn_at is null
    and p.status = 'active' and (p.email_verified_at is not null or u.email_confirmed_at is not null);
$$;
revoke all on function public.workshop_city_count(text, text) from public, anon, authenticated;
grant execute on function public.workshop_city_count(text, text) to service_role;

-- Save (or change) my interest. Changing it never adds a second row. Returns the city's verified count and, when this
-- signup took the city past the review number, the id of the automatic notice the server must now send.
create or replace function public.workshop_interest_save(p_city text, p_session text, p_date date default null,
  p_venue text default null, p_program text default 'sugpuin-ai')
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); cfg jsonb := public.workshop_settings(); n int; notice bigint; region text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'pilot_off'; end if;
  if not public.workshop_member_verified(me) then raise exception 'not_verified'; end if;
  if p_program !~ '^[a-z0-9-]{2,40}$' then raise exception 'bad_input'; end if;
  select c.region_code into region from public.ph_cities c where c.code = p_city;
  if region is null or not (cfg->'regions') ? region then raise exception 'outside_pilot'; end if;
  if p_session not in ('am', 'pm', 'either') then raise exception 'bad_input'; end if;
  if p_date is not null and (p_date < (now() at time zone 'Asia/Manila')::date or p_date > (now() at time zone 'Asia/Manila')::date + 366) then
    raise exception 'bad_date';
  end if;
  p_venue := nullif(btrim(coalesce(p_venue, '')), '');
  if p_venue is not null and char_length(p_venue) > 200 then raise exception 'bad_input'; end if;
  -- At most 3 cities per member and program, so one person cannot lift many counts.
  if (select count(*) from public.workshop_interest w where w.user_id = me and w.program_key = p_program
        and w.withdrawn_at is null and w.city_code <> p_city) >= 3 then
    raise exception 'too_many_cities';
  end if;
  insert into public.workshop_interest (user_id, program_key, city_code, session_pref, preferred_date, venue_pref)
  values (me, p_program, p_city, p_session, p_date, p_venue)
  on conflict (user_id, program_key, city_code) do update
    set session_pref = excluded.session_pref, preferred_date = excluded.preferred_date, venue_pref = excluded.venue_pref,
        withdrawn_at = null, updated_at = now();
  n := public.workshop_city_count(p_program, p_city);
  if n >= coalesce((cfg->>'review_threshold')::int, 25) then
    insert into public.workshop_notices (program_key, city_code, kind, signups_at_send)
    values (p_program, p_city, 'auto', n) on conflict do nothing returning id into notice;
  end if;
  return jsonb_build_object('count', n, 'auto_notice', notice);
end $$;
revoke all on function public.workshop_interest_save(text, text, date, text, text) from public, anon;
grant execute on function public.workshop_interest_save(text, text, date, text, text) to authenticated;

create or replace function public.workshop_interest_withdraw(p_city text, p_program text default 'sugpuin-ai') returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  update public.workshop_interest set withdrawn_at = now(), updated_at = now()
  where user_id = auth.uid() and program_key = p_program and city_code = p_city and withdrawn_at is null;
end $$;
revoke all on function public.workshop_interest_withdraw(text, text) from public, anon;
grant execute on function public.workshop_interest_withdraw(text, text) to authenticated;

-- Public: verified signups per city, numbers only. Empty while the pilot is off.
create or replace function public.workshop_counts(p_program text default 'sugpuin-ai', p_region text default null)
returns table (city_code text, city text, province text, region_code text, signups int)
language sql stable security definer set search_path = public as $$
  select c.code, c.name, c.province, c.region_code, count(*)::int
  from public.workshop_interest w
  join public.ph_cities c on c.code = w.city_code
  join public.profiles p on p.id = w.user_id join auth.users u on u.id = w.user_id
  where coalesce((public.workshop_settings()->>'enabled')::boolean, false)
    and w.program_key = p_program and w.withdrawn_at is null
    and (p_region is null or c.region_code = p_region)
    and p.status = 'active' and (p.email_verified_at is not null or u.email_confirmed_at is not null)
  group by c.code, c.name, c.province, c.region_code
  order by count(*) desc, c.name
  limit 400;
$$;
revoke all on function public.workshop_counts(text, text) from public;
grant execute on function public.workshop_counts(text, text) to anon, authenticated;

-- Coordinators: demand per city in their scope. Separate totals: verified interest (by AM / PM / Either), confirmed
-- seats and waitlist in upcoming sessions there, people who signed up but hold no seat yet.
create or replace function public.workshop_demand(p_program text default 'sugpuin-ai', p_region text default null)
returns table (city_code text, city text, province text, region_code text, signups int, am int, pm int, either int,
  confirmed int, waitlisted int, needing_seat int, upcoming_sessions int, flagged boolean,
  last_notice_kind text, last_notice_at timestamptz, auto_sent boolean)
language plpgsql stable security definer set search_path = public as $$
declare cfg jsonb := public.workshop_settings();
begin
  if auth.uid() is null or not public.has_role(array['super_admin','admin','chapter_leader']) then raise exception 'not_allowed'; end if;
  return query
  with verified as (
    select w.user_id, w.city_code, w.session_pref from public.workshop_interest w
    join public.profiles p on p.id = w.user_id join auth.users u on u.id = w.user_id
    where w.program_key = p_program and w.withdrawn_at is null
      and p.status = 'active' and (p.email_verified_at is not null or u.email_confirmed_at is not null)
  ), sessions as (
    select e.id, e.city_code from public.events e
    where e.program_key = p_program and e.city_code is not null and e.status = 'scheduled' and e.starts_at >= now() - interval '1 day'
  ), seats as (
    select s.city_code, r.user_id, r.status from public.event_registrations r join sessions s on s.id = r.event_id
    where r.status in ('confirmed', 'waitlisted')
  ), cities as (
    select v.city_code from verified v union select s.city_code from sessions s
  )
  select c.code, c.name, c.province, c.region_code,
    (select count(*)::int from verified v where v.city_code = c.code),
    (select count(*)::int from verified v where v.city_code = c.code and v.session_pref = 'am'),
    (select count(*)::int from verified v where v.city_code = c.code and v.session_pref = 'pm'),
    (select count(*)::int from verified v where v.city_code = c.code and v.session_pref = 'either'),
    (select count(*)::int from seats x where x.city_code = c.code and x.status = 'confirmed'),
    (select count(*)::int from seats x where x.city_code = c.code and x.status = 'waitlisted'),
    (select count(*)::int from verified v where v.city_code = c.code
       and not exists (select 1 from seats x where x.city_code = c.code and x.user_id = v.user_id)),
    (select count(*)::int from sessions s where s.city_code = c.code),
    (select count(*) from verified v where v.city_code = c.code) >= coalesce((cfg->>'review_threshold')::int, 25),
    n.kind, n.created_at,
    exists (select 1 from public.workshop_notices a where a.program_key = p_program and a.city_code = c.code and a.kind = 'auto')
  from cities k join public.ph_cities c on c.code = k.city_code
  left join lateral (select x.kind, x.created_at from public.workshop_notices x
                     where x.program_key = p_program and x.city_code = c.code order by x.created_at desc limit 1) n on true
  where (p_region is null or c.region_code = p_region) and public.workshop_covers(c.code)
  order by 5 desc, c.name
  limit 400;
end $$;
revoke all on function public.workshop_demand(text, text) from public, anon;
grant execute on function public.workshop_demand(text, text) to authenticated;

-- Coordinators: send a notice by hand (from 15 verified signups; once a week per city). Returns the notice id; the server
-- then sends it to workshop_notice_recipients().
create or replace function public.workshop_notify_manual(p_city text, p_program text default 'sugpuin-ai') returns bigint
language plpgsql security definer set search_path = public as $$
declare cfg jsonb := public.workshop_settings(); n int; id_ bigint;
begin
  if auth.uid() is null or not public.workshop_covers(p_city) then raise exception 'not_allowed'; end if;
  if not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'pilot_off'; end if;
  n := public.workshop_city_count(p_program, p_city);
  if n < coalesce((cfg->>'manual_min')::int, 15) then raise exception 'below_minimum'; end if;
  if exists (select 1 from public.workshop_notices x where x.program_key = p_program and x.city_code = p_city
             and x.kind = 'manual' and x.created_at > now() - interval '7 days') then
    raise exception 'sent_recently';
  end if;
  insert into public.workshop_notices (program_key, city_code, kind, sent_by, signups_at_send)
  values (p_program, p_city, 'manual', auth.uid(), n) returning id into id_;
  return id_;
end $$;
revoke all on function public.workshop_notify_manual(text, text) from public, anon;
grant execute on function public.workshop_notify_manual(text, text) to authenticated;

-- Coordinators: open a session (date, AM / PM / whole day, venue, seats). It is published at once with registration
-- open. Members who signed up in that city are told: automatically from the review number (25), or when the
-- coordinator ticks "notify" and the city has at least the manual number (15). Returns the event and notice ids.
create or replace function public.workshop_open_session(p_city text, p_starts timestamptz, p_ends timestamptz, p_session text,
  p_venue text, p_capacity int, p_title text, p_description text default null, p_notify boolean default false,
  p_program text default 'sugpuin-ai')
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg jsonb := public.workshop_settings(); me uuid := auth.uid(); city record; chapter uuid; ev uuid; n int; notice bigint;
begin
  if me is null or not public.workshop_covers(p_city) then raise exception 'not_allowed'; end if;
  if not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'pilot_off'; end if;
  select c.code, c.name, c.province into city from public.ph_cities c where c.code = p_city;
  if city.code is null then raise exception 'bad_input'; end if;
  if p_session not in ('am', 'pm', 'whole_day') or p_capacity is null or p_capacity not between 1 and 5000
     or p_starts is null or p_starts < now() or (p_ends is not null and p_ends <= p_starts)
     or nullif(btrim(coalesce(p_venue, '')), '') is null or char_length(p_venue) > 200
     or nullif(btrim(coalesce(p_title, '')), '') is null or char_length(p_title) > 160
     or char_length(coalesce(p_description, '')) > 4000 then
    raise exception 'bad_input';
  end if;
  -- A chapter leader's session belongs to their chapter (so only they and admins can edit it).
  if not public.is_admin() then
    select r.chapter_id into chapter from public.roles r join public.chapters ch on ch.id = r.chapter_id
    where r.user_id = me and r.role = 'chapter_leader'
      and (ch.city_code = p_city or (ch.city_code is null and nullif(btrim(ch.city), '') is null
                                     and lower(btrim(ch.province)) = lower(city.province)))
    limit 1;
  end if;
  insert into public.events (type, title, slug, description, starts_at, ends_at, venue, city, province, chapter_id, status,
    capacity, registration_open, published, program_key, city_code, session)
  values ('workshop', btrim(p_title),
    'workshop-' || trim(both '-' from regexp_replace(lower(city.name), '[^a-z0-9]+', '-', 'g')) || '-'
      || to_char(p_starts at time zone 'Asia/Manila', 'YYYY-MM-DD') || '-' || substr(md5(random()::text), 1, 4),
    nullif(btrim(coalesce(p_description, '')), ''), p_starts, p_ends, btrim(p_venue), city.name, city.province, chapter,
    'scheduled', p_capacity, true, true, p_program, p_city, p_session)
  returning id into ev;
  insert into public.audit_log (actor_id, action, table_name, row_id, detail)
  values (me, 'workshop_open_session', 'events', ev::text, jsonb_build_object('city_code', p_city, 'capacity', p_capacity));
  n := public.workshop_city_count(p_program, p_city);
  if n >= coalesce((cfg->>'review_threshold')::int, 25) or (p_notify and n >= coalesce((cfg->>'manual_min')::int, 15)) then
    insert into public.workshop_notices (program_key, city_code, kind, event_id, sent_by, signups_at_send)
    values (p_program, p_city, 'session', ev, me, n) on conflict do nothing returning id into notice;
  end if;
  return jsonb_build_object('event_id', ev, 'notice', notice, 'signups', n);
end $$;
revoke all on function public.workshop_open_session(text, timestamptz, timestamptz, text, text, int, text, text, boolean, text) from public, anon;
grant execute on function public.workshop_open_session(text, timestamptz, timestamptz, text, text, int, text, text, boolean, text) to authenticated;

-- Server only: who receives a notice (verified members signed up in that city; for a session notice, those who do not
-- already hold a seat or waitlist place in it). Records how many.
create or replace function public.workshop_notice_recipients(p_notice bigint) returns setof uuid
language plpgsql security definer set search_path = public as $$
declare n record; total int;
begin
  select * into n from public.workshop_notices where id = p_notice;
  if n.id is null then return; end if;
  return query
    select w.user_id from public.workshop_interest w
    join public.profiles p on p.id = w.user_id join auth.users u on u.id = w.user_id
    where w.program_key = n.program_key and w.city_code = n.city_code and w.withdrawn_at is null
      and p.status = 'active' and (p.email_verified_at is not null or u.email_confirmed_at is not null)
      and (n.kind <> 'session' or not exists (select 1 from public.event_registrations r where r.event_id = n.event_id
                                              and r.user_id = w.user_id and r.status <> 'cancelled'));
  get diagnostics total = row_count;
  update public.workshop_notices set recipients = total where id = p_notice;
end $$;
revoke all on function public.workshop_notice_recipients(bigint) from public, anon, authenticated;
grant execute on function public.workshop_notice_recipients(bigint) to service_role;

-- Server only: the coordinators of a city (admins and the chapter leaders whose chapter covers it), for the review alert.
create or replace function public.workshop_city_coordinators(p_city text) returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct r.user_id from public.roles r
  left join public.chapters ch on ch.id = r.chapter_id
  join public.ph_cities c on c.code = p_city
  where r.role in ('super_admin', 'admin')
     or (r.role = 'chapter_leader' and (ch.city_code = c.code
         or (ch.city_code is null and nullif(btrim(ch.city), '') is null and lower(btrim(ch.province)) = lower(c.province))));
$$;
revoke all on function public.workshop_city_coordinators(text) from public, anon, authenticated;
grant execute on function public.workshop_city_coordinators(text) to service_role;

-- Members: take a seat in any open event (workshops and every other event type). Verified accounts only. The event
-- row is locked, so two people can never take the last seat at once. Full = waitlist, in order.
create or replace function public.event_take_seat(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); ev record; mine record; taken int; st text; prof record; mail text; pos int;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.workshop_member_verified(me) then raise exception 'not_verified'; end if;
  select * into ev from public.events where id = p_event for update;
  if ev.id is null or not ev.published or ev.status <> 'scheduled' then raise exception 'not_found'; end if;
  if not ev.registration_open or coalesce(ev.ends_at, ev.starts_at) < now() then raise exception 'closed'; end if;
  select r.id, r.status into mine from public.event_registrations r
  where r.event_id = p_event and r.user_id = me and r.status <> 'cancelled' order by r.created_at limit 1;
  if mine.id is not null then
    st := mine.status;
  else
    select count(*) into taken from public.event_registrations r where r.event_id = p_event and r.status = 'confirmed';
    st := case when ev.capacity is null or taken < ev.capacity then 'confirmed' else 'waitlisted' end;
    select p.full_name, p.mobile, p.city into prof from public.profiles p where p.id = me;
    select u.email into mail from auth.users u where u.id = me;
    insert into public.event_registrations (event_id, user_id, full_name, email, mobile, city, status, via, waitlisted_at, updated_at)
    values (p_event, me, coalesce(nullif(btrim(prof.full_name), ''), split_part(mail, '@', 1)), mail, prof.mobile, prof.city,
            st, 'member', case when st = 'waitlisted' then clock_timestamp() end, now());
  end if;
  if st = 'waitlisted' then
    select count(*) + 1 into pos from public.event_registrations r
    where r.event_id = p_event and r.status = 'waitlisted'
      and (r.waitlisted_at, r.id) < (select r2.waitlisted_at, r2.id from public.event_registrations r2
                                     where r2.event_id = p_event and r2.user_id = me and r2.status = 'waitlisted' limit 1);
  end if;
  return jsonb_build_object('status', st, 'position', pos);
end $$;
revoke all on function public.event_take_seat(uuid) from public, anon;
grant execute on function public.event_take_seat(uuid) to authenticated;

-- Members: give up my seat or waitlist place. If a confirmed seat frees up, the first person on the waitlist gets it;
-- their id is returned so the server can tell them.
create or replace function public.event_cancel_seat(p_event uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); ev record; had_seat boolean; next_id uuid; next_user uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into ev from public.events where id = p_event for update;
  if ev.id is null then raise exception 'not_found'; end if;
  select exists (select 1 from public.event_registrations r where r.event_id = p_event and r.user_id = me and r.status = 'confirmed') into had_seat;
  update public.event_registrations set status = 'cancelled', updated_at = now()
  where event_id = p_event and user_id = me and status <> 'cancelled';
  if had_seat and ev.status = 'scheduled' and coalesce(ev.ends_at, ev.starts_at) >= now()
     and (ev.capacity is null or (select count(*) from public.event_registrations r where r.event_id = p_event and r.status = 'confirmed') < ev.capacity) then
    select r.id, r.user_id into next_id, next_user from public.event_registrations r
    where r.event_id = p_event and r.status = 'waitlisted' order by r.waitlisted_at, r.id limit 1 for update;
    if next_id is not null then
      update public.event_registrations set status = 'confirmed', updated_at = now() where id = next_id;
    end if;
  end if;
  return next_user;
end $$;
revoke all on function public.event_cancel_seat(uuid) from public, anon;
grant execute on function public.event_cancel_seat(uuid) to authenticated;

-- Public: seats taken and waitlist length for open events (numbers only).
create or replace function public.event_seat_counts(ids uuid[]) returns table (event_id uuid, confirmed int, waitlisted int)
language sql stable security definer set search_path = public as $$
  select e.id,
    (select count(*)::int from public.event_registrations r where r.event_id = e.id and r.status = 'confirmed'),
    (select count(*)::int from public.event_registrations r where r.event_id = e.id and r.status = 'waitlisted')
  from public.events e where e.id = any(ids[1:200]) and e.published and e.status <> 'draft';
$$;
revoke all on function public.event_seat_counts(uuid[]) from public;
grant execute on function public.event_seat_counts(uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. Notification settings: "Workshops and events" (the member asked for these by signing up, so on by default).
-- ---------------------------------------------------------------------------
alter table public.notification_prefs add column if not exists workshops_push boolean not null default true;
alter table public.notification_prefs add column if not exists workshops_email boolean not null default true;
alter table public.member_notifications drop constraint if exists member_notifications_kind_check;
alter table public.member_notifications add constraint member_notifications_kind_check
  check (kind in ('message', 'lead', 'quote', 'request', 'notice', 'record', 'workshop'));
