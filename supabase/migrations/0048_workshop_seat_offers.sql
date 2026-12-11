-- Workshop Pilot Phase 4 (10 Dec 2026): coordinator view by scope, seat offers from the waitlist, reschedules kept in
-- sync. Additive: new columns, two new server-only tables, new and replaced functions. No existing row is changed or
-- deleted. Needs 0045 (0047 is independent). Take a backup before applying. Undo:
-- supabase/rollback/0048_workshop_seat_offers_undo.sql.
--
--   1. workshop_settings() also knows offer_hours (24) and qr_attendance (false, a later phase). The settings row is
--      not changed; the numbers are defaults until an admin saves Settings.
--   2. Coordinator scope: a chapter leader's chapter covers one city (city code), one province, or a whole region (a
--      chapter with only a region). Admins are national. One helper, workshop_chapter_covers(), used everywhere.
--   3. Seats: a freed seat is OFFERED to the next eligible person on the waitlist, who confirms or declines before the
--      offer ends (offer_hours, cut short before the session starts). Declined, expired and cancelled places move the
--      offer on, in waitlist order. Offers count as held seats, so a session is never overbooked.
--      One seat per member per program and city among upcoming sessions (no double seats in two sessions).
--   4. Reschedules: changing a session's date, time, AM / PM, venue or place, or cancelling it, raises its
--      schedule_version and records the change once, so the event page, the calendar file (SEQUENCE), reminders and the
--      change notice all use the same, current details. Reminders are re-armed for the new date.
--   5. Coordinator functions: totals with offers kept separate, people in a session (names only), change a session,
--      offer free seats now. QR attendance stays off.

-- ---------------------------------------------------------------------------
-- 1. Settings defaults
-- ---------------------------------------------------------------------------
create or replace function public.workshop_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('enabled', false, 'review_threshold', 25, 'manual_min', 15,
           'regions', jsonb_build_array('1300000000', '0300000000', '0400000000'),
           'offer_hours', 24, 'qr_attendance', false)
         || coalesce((select s.value from public.settings s where s.key = 'workshop_pilot'), '{}'::jsonb);
$$;

-- ---------------------------------------------------------------------------
-- 2. New columns
-- ---------------------------------------------------------------------------
alter table public.events add column if not exists schedule_version int not null default 0;
alter table public.events add column if not exists rescheduled_at timestamptz;

alter table public.event_registrations add column if not exists offered_at timestamptz;
alter table public.event_registrations add column if not exists offer_expires_at timestamptz;
alter table public.event_registrations add column if not exists offer_notified_at timestamptz;
alter table public.event_registrations add column if not exists ended_reason text;
alter table public.event_registrations add column if not exists ended_at timestamptz;
-- 'offered' joins confirmed, waitlisted and cancelled (same rule, one more value).
alter table public.event_registrations drop constraint if exists event_registrations_status_check;
alter table public.event_registrations add constraint event_registrations_status_check
  check (status in ('confirmed', 'waitlisted', 'offered', 'cancelled'));
do $$ begin
  alter table public.event_registrations add constraint event_registrations_ended_reason_check check (ended_reason is null
    or ended_reason in ('member', 'declined', 'expired', 'seated_elsewhere'));
exception when duplicate_object then null; end $$;
create index if not exists event_registrations_offers on public.event_registrations (offer_expires_at) where status = 'offered';
create index if not exists event_registrations_news on public.event_registrations (event_id) where offered_at is not null and offer_notified_at is null;

-- ---------------------------------------------------------------------------
-- 3. Server-only records: schedule changes to tell people about, reminders already sent
-- ---------------------------------------------------------------------------
create table if not exists public.event_schedule_changes (
  id bigserial primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  version int not null,
  kind text not null check (kind in ('reschedule', 'cancelled')),
  before jsonb not null,
  after jsonb not null,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  recipients int,
  unique (event_id, version)
);
create index if not exists event_schedule_changes_pending on public.event_schedule_changes (created_at) where delivered_at is null;
alter table public.event_schedule_changes enable row level security;
revoke all on public.event_schedule_changes from anon, authenticated;

create table if not exists public.event_reminders (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'day_before' check (kind in ('day_before')),
  schedule_version int not null,
  sent_at timestamptz not null default now(),
  primary key (event_id, user_id, kind, schedule_version)
);
alter table public.event_reminders enable row level security;
revoke all on public.event_reminders from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Coordinator scope: city, province (none in NCR: Metro Manila is used), region, national
-- ---------------------------------------------------------------------------
-- A chapter covers: its city code; or, with no city, every city of its province; or, with no city and no province,
-- every city of its region (region written as the PSGC code, the short label, e.g. "Region IV-A (CALABARZON)", or the
-- full name). A city typed without a city code covers nothing (two towns can share a name), as in 0045.
create or replace function public.workshop_chapter_covers(p_chapter uuid, p_city text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.chapters ch join public.ph_cities c on c.code = p_city
    left join public.ph_regions g on g.code = c.region_code
    where ch.id = p_chapter
      and (ch.city_code = c.code
           or (ch.city_code is null and nullif(btrim(ch.city), '') is null and nullif(btrim(ch.province), '') is not null
               and lower(btrim(ch.province)) = lower(c.province))
           or (ch.city_code is null and nullif(btrim(ch.city), '') is null and nullif(btrim(ch.province), '') is null
               and nullif(btrim(ch.region), '') is not null
               and lower(btrim(ch.region)) in (lower(c.region_code), lower(g.label), lower(g.name)))));
$$;
revoke all on function public.workshop_chapter_covers(uuid, text) from public, anon, authenticated;
grant execute on function public.workshop_chapter_covers(uuid, text) to service_role;

create or replace function public.workshop_covers(p_city text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.roles r
    where r.user_id = auth.uid() and r.role = 'chapter_leader' and r.chapter_id is not null
      and public.workshop_chapter_covers(r.chapter_id, p_city));
$$;

create or replace function public.workshop_city_coordinators(p_city text) returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct r.user_id from public.roles r
  where r.role in ('super_admin', 'admin')
     or (r.role = 'chapter_leader' and r.chapter_id is not null and public.workshop_chapter_covers(r.chapter_id, p_city));
$$;

-- What the signed-in coordinator covers, for the top of the coordinator view.
create or replace function public.workshop_my_scope()
returns table (level text, label text, chapter_id uuid, region_code text)
language sql stable security definer set search_path = public as $$
  select 'national', 'All pilot cities (national)', null::uuid, null::text where public.is_admin()
  union all
  select case when ch.city_code is not null then 'city'
              when nullif(btrim(ch.city), '') is not null then 'none'
              when nullif(btrim(ch.province), '') is not null then 'province'
              when g.code is not null then 'region' else 'none' end,
         case when ch.city_code is not null then coalesce(c.name || coalesce(', ' || c.province, ''), ch.name)
              when nullif(btrim(ch.city), '') is not null then ch.name
              when nullif(btrim(ch.province), '') is not null then btrim(ch.province)
              when g.code is not null then g.label else ch.name end,
         ch.id, coalesce(c.region_code, g.code)
  from public.roles r join public.chapters ch on ch.id = r.chapter_id
  left join public.ph_cities c on c.code = ch.city_code
  left join public.ph_regions g on ch.city_code is null and nullif(btrim(ch.province), '') is null
    and lower(btrim(coalesce(ch.region, ''))) in (lower(g.code), lower(g.label), lower(g.name))
  where r.user_id = auth.uid() and r.role = 'chapter_leader' and not public.is_admin();
$$;
revoke all on function public.workshop_my_scope() from public, anon;
grant execute on function public.workshop_my_scope() to authenticated;

-- Opening a session: a chapter leader's session goes under their most specific chapter that covers the city.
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
  if not public.is_admin() then
    select r.chapter_id into chapter from public.roles r join public.chapters ch on ch.id = r.chapter_id
    where r.user_id = me and r.role = 'chapter_leader' and public.workshop_chapter_covers(r.chapter_id, p_city)
    order by (ch.city_code is not null) desc, (nullif(btrim(ch.province), '') is not null) desc limit 1;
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

-- ---------------------------------------------------------------------------
-- 5. Seats and offers
-- ---------------------------------------------------------------------------
-- Does this member hold a place with one of these statuses in ANOTHER upcoming session of the same program and city?
create or replace function public.event_seated_elsewhere(p_event uuid, p_user uuid, p_statuses text[] default array['confirmed', 'offered'])
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.events e join public.events o on o.program_key = e.program_key and o.city_code = e.city_code and o.id <> e.id
    join public.event_registrations r on r.event_id = o.id
    where e.id = p_event and e.program_key is not null and e.city_code is not null
      and o.status = 'scheduled' and coalesce(o.ends_at, o.starts_at) >= now()
      and r.user_id = p_user and r.status = any(p_statuses));
$$;
revoke all on function public.event_seated_elsewhere(uuid, uuid, text[]) from public, anon, authenticated;
grant execute on function public.event_seated_elsewhere(uuid, uuid, text[]) to service_role;

-- A member who now holds a seat leaves the waitlists of the other upcoming sessions of the same program and city.
create or replace function public.event_leave_other_waitlists(p_event uuid, p_user uuid) returns void
language sql security definer set search_path = public as $$
  update public.event_registrations r set status = 'cancelled', ended_reason = 'seated_elsewhere', ended_at = now(), updated_at = now()
  from public.events e, public.events o
  where e.id = p_event and e.program_key is not null and e.city_code is not null
    and o.program_key = e.program_key and o.city_code = e.city_code and o.id <> e.id
    and r.event_id = o.id and r.user_id = p_user and r.status = 'waitlisted';
$$;
revoke all on function public.event_leave_other_waitlists(uuid, uuid) from public, anon, authenticated;
grant execute on function public.event_leave_other_waitlists(uuid, uuid) to service_role;

-- One member's seat actions run one at a time (two phones, a double tap, two sessions at once).
create or replace function public.event_member_lock(p_user uuid) returns void
language sql security definer set search_path = public as $$
  select pg_advisory_xact_lock(hashtextextended('event_seat:' || p_user::text, 0));
$$;
revoke all on function public.event_member_lock(uuid) from public, anon, authenticated;
grant execute on function public.event_member_lock(uuid) to service_role;

-- The approved workflow, in one place. Locks the event, ends offers that ran out, then offers each free seat to the
-- next ELIGIBLE person on the waitlist, oldest first (still verified, no seat in another session of the same program
-- and city). Seats held = confirmed + offered, so it never overbooks. An offer lasts offer_hours (24 by default) but
-- ends 1 hour before the start; when less than 30 minutes would be left (or offer_hours is 0), the seat is confirmed
-- straight away, as before. Returns how many people were offered or given a seat. Each of them is marked for a notice
-- (offer_notified_at empty), and so is each person whose offer ran out.
create or replace function public.event_fill_offers(p_event uuid) returns int
language plpgsql security definer set search_path = public as $$
declare ev record; hours numeric := coalesce((public.workshop_settings()->>'offer_hours')::numeric, 24); held int;
  nxt record;
  ends timestamptz; made int := 0;
begin
  select * into ev from public.events where id = p_event for update;
  if ev.id is null then return 0; end if;
  update public.event_registrations set status = 'cancelled', ended_reason = 'expired', ended_at = now(), updated_at = now(),
    offer_notified_at = null
  where event_id = p_event and status = 'offered' and offer_expires_at <= now();
  if ev.status <> 'scheduled' or not ev.published or not ev.registration_open or ev.capacity is null
     or coalesce(ev.ends_at, ev.starts_at) < now() then
    return 0;
  end if;
  -- People with a confirmed seat in another session of the same program and city leave this waitlist (they keep that seat).
  update public.event_registrations r set status = 'cancelled', ended_reason = 'seated_elsewhere', ended_at = now(), updated_at = now()
  where r.event_id = p_event and r.status = 'waitlisted' and public.event_seated_elsewhere(p_event, r.user_id, array['confirmed']);
  loop
    select count(*) into held from public.event_registrations r where r.event_id = p_event and r.status in ('confirmed', 'offered');
    exit when held >= ev.capacity;
    -- Next eligible: oldest waitlist place whose account is still in good standing and who is not waiting on an offer
    -- in another session of the same program and city (the others keep their place for later).
    select r.id, r.user_id into nxt from public.event_registrations r
    where r.event_id = p_event and r.status = 'waitlisted' and public.workshop_member_verified(r.user_id)
      and not public.event_seated_elsewhere(p_event, r.user_id, array['offered'])
    order by r.waitlisted_at, r.id limit 1 for update;
    exit when not found;
    ends := least(now() + make_interval(secs => (hours * 3600)::double precision), ev.starts_at - interval '1 hour');
    if hours <= 0 or ends < now() + interval '30 minutes' then
      update public.event_registrations set status = 'confirmed', offered_at = now(), offer_expires_at = null,
        offer_notified_at = null, updated_at = now() where id = nxt.id;
      perform public.event_leave_other_waitlists(p_event, nxt.user_id);
    else
      update public.event_registrations set status = 'offered', offered_at = now(), offer_expires_at = ends,
        offer_notified_at = null, updated_at = now() where id = nxt.id;
    end if;
    made := made + 1;
  end loop;
  return made;
end $$;
revoke all on function public.event_fill_offers(uuid) from public, anon, authenticated;
grant execute on function public.event_fill_offers(uuid) to service_role;

-- Members: take a seat (or a waitlist place when the seats are all held). Replaces 0045's version: the waitlist is
-- served first, offers count as held seats, and one seat per program and city among upcoming sessions.
create or replace function public.event_take_seat(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); ev record; mine record; held int; st text; prof record; mail text; pos int; ends timestamptz;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.workshop_member_verified(me) then raise exception 'not_verified'; end if;
  perform public.event_member_lock(me);
  perform public.event_fill_offers(p_event);   -- ends offers that ran out and serves the waitlist before anyone new
  select * into ev from public.events where id = p_event for update;
  if ev.id is null or not ev.published or ev.status <> 'scheduled' then raise exception 'not_found'; end if;
  if not ev.registration_open or coalesce(ev.ends_at, ev.starts_at) < now() then raise exception 'closed'; end if;
  select r.id, r.status, r.offer_expires_at into mine from public.event_registrations r
  where r.event_id = p_event and r.user_id = me and r.status <> 'cancelled' order by r.created_at limit 1;
  if mine.id is not null then
    st := mine.status; ends := mine.offer_expires_at;
  else
    if public.event_seated_elsewhere(p_event, me) then raise exception 'already_seated'; end if;
    select count(*) into held from public.event_registrations r where r.event_id = p_event and r.status in ('confirmed', 'offered');
    st := case when ev.capacity is null or held < ev.capacity then 'confirmed' else 'waitlisted' end;
    select p.full_name, p.mobile, p.city into prof from public.profiles p where p.id = me;
    select u.email into mail from auth.users u where u.id = me;
    insert into public.event_registrations (event_id, user_id, full_name, email, mobile, city, status, via, waitlisted_at, updated_at)
    values (p_event, me, coalesce(nullif(btrim(prof.full_name), ''), split_part(mail, '@', 1)), mail, prof.mobile, prof.city,
            st, 'member', case when st = 'waitlisted' then clock_timestamp() end, now());
    if st = 'confirmed' then perform public.event_leave_other_waitlists(p_event, me); end if;
  end if;
  if st = 'waitlisted' then
    select count(*) + 1 into pos from public.event_registrations r
    where r.event_id = p_event and r.status = 'waitlisted'
      and (r.waitlisted_at, r.id) < (select r2.waitlisted_at, r2.id from public.event_registrations r2
                                     where r2.event_id = p_event and r2.user_id = me and r2.status = 'waitlisted' limit 1);
  end if;
  return jsonb_build_object('status', st, 'position', pos, 'offer_expires_at', ends);
end $$;

-- Members: answer a seat offer. Yes = confirmed seat (and they leave the other waitlists of the same program and
-- city; any other offer they hold there is declined and moves on). No = the offer moves to the next person.
create or replace function public.event_offer_respond(p_event uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); mine record; other record;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform public.event_member_lock(me);
  perform public.event_fill_offers(p_event);   -- an offer past its time ends here and moves on
  select r.id into mine from public.event_registrations r
  where r.event_id = p_event and r.user_id = me and r.status = 'offered' for update;
  if mine.id is null then
    if exists (select 1 from public.event_registrations r where r.event_id = p_event and r.user_id = me and r.ended_reason = 'expired'
               and r.status = 'cancelled' and r.ended_at > now() - interval '7 days') then
      raise exception 'offer_expired';
    end if;
    raise exception 'no_offer';
  end if;
  if p_accept then
    if not public.workshop_member_verified(me) then raise exception 'not_verified'; end if;
    if public.event_seated_elsewhere(p_event, me, array['confirmed']) then raise exception 'already_seated'; end if;
    update public.event_registrations set status = 'confirmed', offer_expires_at = null,
      offer_notified_at = coalesce(offer_notified_at, now()), updated_at = now() where id = mine.id;
    perform public.event_leave_other_waitlists(p_event, me);
    for other in
      select r.id, r.event_id from public.event_registrations r join public.events e on e.id = p_event
      join public.events o on o.id = r.event_id and o.program_key = e.program_key and o.city_code = e.city_code and o.id <> e.id
      where e.program_key is not null and r.user_id = me and r.status = 'offered'
    loop
      update public.event_registrations set status = 'cancelled', ended_reason = 'seated_elsewhere', ended_at = now(),
        offer_notified_at = coalesce(offer_notified_at, now()), updated_at = now() where id = other.id;
      perform public.event_fill_offers(other.event_id);
    end loop;
    return jsonb_build_object('status', 'confirmed');
  end if;
  update public.event_registrations set status = 'cancelled', ended_reason = 'declined', ended_at = now(), offer_expires_at = null,
    offer_notified_at = coalesce(offer_notified_at, now()), updated_at = now() where id = mine.id;
  perform public.event_fill_offers(p_event);
  return jsonb_build_object('status', 'declined');
end $$;
revoke all on function public.event_offer_respond(uuid, boolean) from public, anon;
grant execute on function public.event_offer_respond(uuid, boolean) to authenticated;

-- Members: give up my seat, offer or waitlist place. A freed seat is offered to the next eligible person (see
-- event_fill_offers); the server tells them. Returns null (0045 returned the promoted member; now every notice goes
-- through the seat-news list below).
create or replace function public.event_cancel_seat(p_event uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); ev record;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform public.event_member_lock(me);
  select * into ev from public.events where id = p_event for update;
  if ev.id is null then raise exception 'not_found'; end if;
  update public.event_registrations set status = 'cancelled', ended_reason = 'member', ended_at = now(), offer_expires_at = null,
    offer_notified_at = coalesce(offer_notified_at, case when offered_at is not null then now() end), updated_at = now()
  where event_id = p_event and user_id = me and status <> 'cancelled';
  perform public.event_fill_offers(p_event);
  return null;
end $$;

-- Server (hourly, and after each change): end every offer that ran out and move it on. Returns how many moved.
create or replace function public.event_expire_offers() returns int
language plpgsql security definer set search_path = public as $$
declare e uuid; made int := 0;
begin
  for e in select distinct r.event_id from public.event_registrations r where r.status = 'offered' and r.offer_expires_at <= now()
  loop
    made := made + public.event_fill_offers(e);
  end loop;
  return made;
end $$;
revoke all on function public.event_expire_offers() from public, anon, authenticated;
grant execute on function public.event_expire_offers() to service_role;

-- Public: seats for open events, numbers only. Now with offers waiting for an answer (they hold a seat).
drop function if exists public.event_seat_counts(uuid[]);
create function public.event_seat_counts(ids uuid[]) returns table (event_id uuid, confirmed int, waitlisted int, offered int)
language sql stable security definer set search_path = public as $$
  select e.id,
    (select count(*)::int from public.event_registrations r where r.event_id = e.id and r.status = 'confirmed'),
    (select count(*)::int from public.event_registrations r where r.event_id = e.id and r.status = 'waitlisted'),
    (select count(*)::int from public.event_registrations r where r.event_id = e.id and r.status = 'offered')
  from public.events e where e.id = any(ids[1:200]) and e.published and e.status <> 'draft';
$$;
revoke all on function public.event_seat_counts(uuid[]) from public;
grant execute on function public.event_seat_counts(uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Reschedules: one version number for the page, the calendar file, reminders and the change notice
-- ---------------------------------------------------------------------------
create or replace function public.events_schedule_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'scheduled'
     and (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at
          or new.venue is distinct from old.venue or new.city is distinct from old.city or new.province is distinct from old.province
          or new.city_code is distinct from old.city_code or new.session is distinct from old.session
          or new.online_url is distinct from old.online_url or new.status = 'cancelled') then
    new.schedule_version := old.schedule_version + 1;
    new.rescheduled_at := now();
  end if;
  return new;
end $$;
drop trigger if exists events_schedule_version on public.events;
create trigger events_schedule_version before update on public.events for each row execute function public.events_schedule_version();

create or replace function public.events_schedule_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.schedule_version > old.schedule_version then
    insert into public.event_schedule_changes (event_id, version, kind, before, after)
    values (new.id, new.schedule_version, case when new.status = 'cancelled' then 'cancelled' else 'reschedule' end,
      jsonb_build_object('starts_at', old.starts_at, 'ends_at', old.ends_at, 'venue', old.venue, 'city', old.city,
        'province', old.province, 'session', old.session, 'online_url', old.online_url, 'status', old.status),
      jsonb_build_object('starts_at', new.starts_at, 'ends_at', new.ends_at, 'venue', new.venue, 'city', new.city,
        'province', new.province, 'session', new.session, 'online_url', new.online_url, 'status', new.status))
    on conflict (event_id, version) do nothing;
    -- An earlier start shortens offers still waiting (they end 1 hour before the start).
    update public.event_registrations set offer_expires_at = least(offer_expires_at, new.starts_at - interval '1 hour')
    where event_id = new.id and status = 'offered';
  end if;
  -- More seats, or registration reopened: offer them to the waitlist straight away.
  if new.status = 'scheduled' and (coalesce(new.capacity, 2147483647) > coalesce(old.capacity, 2147483647)
                                   or (new.registration_open and not old.registration_open)
                                   or new.schedule_version > old.schedule_version) then
    perform public.event_fill_offers(new.id);
  end if;
  return null;
end $$;
drop trigger if exists events_schedule_after on public.events;
create trigger events_schedule_after after update on public.events for each row execute function public.events_schedule_after();
revoke all on function public.events_schedule_version() from public, anon, authenticated;
revoke all on function public.events_schedule_after() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Coordinator view
-- ---------------------------------------------------------------------------
-- Demand per city in the coordinator's scope. Separate totals: verified sign-ups (AM / PM / Either), confirmed seats,
-- seat offers waiting for an answer, waitlist, and people still needing a seat (verified sign-ups with no confirmed
-- seat in an upcoming session there; people on the waitlist or with an open offer still count as needing one).
drop function if exists public.workshop_demand(text, text);
create function public.workshop_demand(p_program text default 'sugpuin-ai', p_region text default null)
returns table (city_code text, city text, province text, region_code text, signups int, am int, pm int, either int,
  confirmed int, offered int, waitlisted int, needing_seat int, upcoming_sessions int, flagged boolean,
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
    where e.program_key = p_program and e.city_code is not null and e.status = 'scheduled' and coalesce(e.ends_at, e.starts_at) >= now()
  ), seats as (
    select s.city_code, r.user_id, r.status from public.event_registrations r join sessions s on s.id = r.event_id
    where r.status in ('confirmed', 'offered', 'waitlisted')
  ), cities as (
    select v.city_code from verified v union select s.city_code from sessions s
  )
  select c.code, c.name, c.province, c.region_code,
    (select count(*)::int from verified v where v.city_code = c.code),
    (select count(*)::int from verified v where v.city_code = c.code and v.session_pref = 'am'),
    (select count(*)::int from verified v where v.city_code = c.code and v.session_pref = 'pm'),
    (select count(*)::int from verified v where v.city_code = c.code and v.session_pref = 'either'),
    (select count(*)::int from seats x where x.city_code = c.code and x.status = 'confirmed'),
    (select count(*)::int from seats x where x.city_code = c.code and x.status = 'offered'),
    (select count(*)::int from seats x where x.city_code = c.code and x.status = 'waitlisted'),
    (select count(*)::int from verified v where v.city_code = c.code
       and not exists (select 1 from seats x where x.city_code = c.code and x.user_id = v.user_id and x.status = 'confirmed')),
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

-- People in one session, for its coordinators: names only (no email or phone), place in line, offer deadline.
create or replace function public.workshop_session_people(p_event uuid)
returns table (place int, full_name text, status text, since timestamptz, offer_expires_at timestamptz, ended_reason text)
language plpgsql stable security definer set search_path = public as $$
declare ev record;
begin
  select e.id, e.city_code, e.chapter_id into ev from public.events e where e.id = p_event;
  if ev.id is null or auth.uid() is null
     or not (public.is_admin() or (ev.city_code is not null and public.workshop_covers(ev.city_code))
             or ev.chapter_id in (select public.my_chapter_ids())) then
    raise exception 'not_allowed';
  end if;
  return query
  select case when r.status = 'waitlisted'
              then (row_number() over (partition by (r.status = 'waitlisted') order by r.waitlisted_at, r.id))::int end,
    coalesce(nullif(btrim(p.full_name), ''), r.full_name, 'Member'), r.status,
    coalesce(case r.status when 'waitlisted' then r.waitlisted_at when 'offered' then r.offered_at when 'cancelled' then r.ended_at end, r.created_at),
    r.offer_expires_at, r.ended_reason
  from public.event_registrations r left join public.profiles p on p.id = r.user_id
  where r.event_id = p_event and (r.status <> 'cancelled' or r.ended_at > now() - interval '30 days')
  order by array_position(array['confirmed', 'offered', 'waitlisted', 'cancelled'], r.status), r.waitlisted_at nulls first, r.created_at
  limit 1000;
end $$;
revoke all on function public.workshop_session_people(uuid) from public, anon;
grant execute on function public.workshop_session_people(uuid) to authenticated;

-- Coordinators: change a session (date and times, AM / PM, venue, seats) or cancel it. Seats can grow (the waitlist is
-- offered the new seats at once) but not drop below the seats already given or offered. The triggers above record the
-- change once and re-arm reminders; the server tells everyone holding a seat, offer or waitlist place.
create or replace function public.workshop_update_session(p_event uuid, p_starts timestamptz, p_ends timestamptz,
  p_session text, p_venue text, p_capacity int, p_cancel boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); ev record; held int; v int;
begin
  select * into ev from public.events where id = p_event for update;
  if me is null or ev.id is null or ev.program_key is null or ev.city_code is null or not public.workshop_covers(ev.city_code) then
    raise exception 'not_allowed';
  end if;
  if ev.status <> 'scheduled' then raise exception 'closed'; end if;
  if p_cancel then
    update public.events set status = 'cancelled', registration_open = false where id = p_event returning schedule_version into v;
  else
    if p_session not in ('am', 'pm', 'whole_day') or p_capacity is null or p_capacity not between 1 and 5000
       or p_starts is null or p_starts < now() or (p_ends is not null and p_ends <= p_starts)
       or nullif(btrim(coalesce(p_venue, '')), '') is null or char_length(p_venue) > 200 then
      raise exception 'bad_input';
    end if;
    select count(*) into held from public.event_registrations r where r.event_id = p_event and r.status in ('confirmed', 'offered');
    if p_capacity < held then raise exception 'below_taken'; end if;
    update public.events set starts_at = p_starts, ends_at = p_ends, session = p_session, venue = btrim(p_venue), capacity = p_capacity
    where id = p_event returning schedule_version into v;
  end if;
  insert into public.audit_log (actor_id, action, table_name, row_id, detail)
  values (me, case when p_cancel then 'workshop_cancel_session' else 'workshop_update_session' end, 'events', p_event::text,
    jsonb_build_object('schedule_version', v, 'capacity', p_capacity));
  return jsonb_build_object('schedule_version', v, 'changed', v > ev.schedule_version);
end $$;
revoke all on function public.workshop_update_session(uuid, timestamptz, timestamptz, text, text, int, boolean) from public, anon;
grant execute on function public.workshop_update_session(uuid, timestamptz, timestamptz, text, text, int, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Server-only delivery lists. Each "claim" marks rows as handled in the same step, so two runs never send twice.
-- ---------------------------------------------------------------------------
-- Seat news: offers made, seats given from the waitlist, offers that ran out.
create or replace function public.event_seat_news_claim(p_limit int default 200)
returns table (event_id uuid, user_id uuid, status text, offer_expires_at timestamptz, ended_reason text)
language sql security definer set search_path = public as $$
  update public.event_registrations r set offer_notified_at = now()
  where r.id in (select x.id from public.event_registrations x
                 where x.offered_at is not null and x.offer_notified_at is null and x.user_id is not null
                 order by x.offered_at limit greatest(1, least(p_limit, 1000)) for update skip locked)
  returning r.event_id, r.user_id, r.status, r.offer_expires_at, r.ended_reason;
$$;
revoke all on function public.event_seat_news_claim(int) from public, anon, authenticated;
grant execute on function public.event_seat_news_claim(int) to service_role;

create or replace function public.event_changes_claim(p_limit int default 50)
returns table (id bigint, event_id uuid, version int, kind text, before jsonb, after jsonb)
language sql security definer set search_path = public as $$
  update public.event_schedule_changes c set delivered_at = now()
  where c.id in (select x.id from public.event_schedule_changes x where x.delivered_at is null
                 order by x.created_at limit greatest(1, least(p_limit, 200)) for update skip locked)
  returning c.id, c.event_id, c.version, c.kind, c.before, c.after;
$$;
revoke all on function public.event_changes_claim(int) from public, anon, authenticated;
grant execute on function public.event_changes_claim(int) to service_role;

-- Who hears about a change: everyone holding a seat, an offer or a waitlist place (members who registered here).
create or replace function public.event_change_recipients(p_change bigint) returns setof uuid
language plpgsql security definer set search_path = public as $$
declare ch record; total int;
begin
  select * into ch from public.event_schedule_changes where id = p_change;
  if ch.id is null then return; end if;
  return query select distinct r.user_id from public.event_registrations r
    where r.event_id = ch.event_id and r.user_id is not null and r.status in ('confirmed', 'offered', 'waitlisted');
  get diagnostics total = row_count;
  update public.event_schedule_changes set recipients = total where id = p_change;
end $$;
revoke all on function public.event_change_recipients(bigint) from public, anon, authenticated;
grant execute on function public.event_change_recipients(bigint) to service_role;

-- Reminders: confirmed seats in sessions starting in 1 to 26 hours, once per schedule version (a reschedule re-arms
-- them for the new date).
create or replace function public.event_reminders_claim(p_limit int default 500)
returns table (event_id uuid, user_id uuid, schedule_version int)
language sql security definer set search_path = public as $$
  insert into public.event_reminders (event_id, user_id, kind, schedule_version)
  select r.event_id, r.user_id, 'day_before', e.schedule_version
  from public.event_registrations r join public.events e on e.id = r.event_id
  where r.status = 'confirmed' and r.user_id is not null and e.status = 'scheduled' and e.published
    and e.starts_at between now() + interval '1 hour' and now() + interval '26 hours'
  limit greatest(1, least(p_limit, 2000))
  on conflict do nothing
  returning event_reminders.event_id, event_reminders.user_id, event_reminders.schedule_version;
$$;
revoke all on function public.event_reminders_claim(int) from public, anon, authenticated;
grant execute on function public.event_reminders_claim(int) to service_role;
