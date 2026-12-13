-- Undo 0048 (Workshop Pilot Phase 4). Puts back 0045's seat rules (a freed seat goes straight to the first person on
-- the waitlist), 0045's coordinator scope (city or province chapters) and 0045's functions, exactly as 0045 made them;
-- removes the offer, reschedule and reminder parts. Offers still open become waitlist places again (same place in
-- line); the change and reminder records are lost (export them first if needed). Every other row stays.

drop trigger if exists events_schedule_after on public.events;
drop trigger if exists events_schedule_version on public.events;
drop function if exists public.events_schedule_after();
drop function if exists public.events_schedule_version();
drop function if exists public.event_reminders_claim(int);
drop function if exists public.event_change_recipients(bigint);
drop function if exists public.event_changes_claim(int);
drop function if exists public.event_seat_news_claim(int);
drop function if exists public.workshop_update_session(uuid, timestamptz, timestamptz, text, text, int, boolean);
drop function if exists public.workshop_session_people(uuid);
drop function if exists public.workshop_my_scope();
drop function if exists public.event_offer_respond(uuid, boolean);
drop function if exists public.event_expire_offers();

-- 0045 versions (they no longer call the helpers dropped at the end).
create or replace function public.workshop_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('enabled', false, 'review_threshold', 25, 'manual_min', 15,
           'regions', jsonb_build_array('1300000000', '0300000000', '0400000000'))
         || coalesce((select s.value from public.settings s where s.key = 'workshop_pilot'), '{}'::jsonb);
$$;
revoke all on function public.workshop_settings() from public;
grant execute on function public.workshop_settings() to anon, authenticated, service_role;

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

drop function if exists public.workshop_demand(text, text);
create function public.workshop_demand(p_program text default 'sugpuin-ai', p_region text default null)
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

drop function if exists public.event_seat_counts(uuid[]);
create function public.event_seat_counts(ids uuid[]) returns table (event_id uuid, confirmed int, waitlisted int)
language sql stable security definer set search_path = public as $$
  select e.id,
    (select count(*)::int from public.event_registrations r where r.event_id = e.id and r.status = 'confirmed'),
    (select count(*)::int from public.event_registrations r where r.event_id = e.id and r.status = 'waitlisted')
  from public.events e where e.id = any(ids[1:200]) and e.published and e.status <> 'draft';
$$;
revoke all on function public.event_seat_counts(uuid[]) from public;
grant execute on function public.event_seat_counts(uuid[]) to anon, authenticated;

drop function if exists public.event_fill_offers(uuid);
drop function if exists public.event_member_lock(uuid);
drop function if exists public.event_leave_other_waitlists(uuid, uuid);
drop function if exists public.event_seated_elsewhere(uuid, uuid, text[]);
drop function if exists public.workshop_chapter_covers(uuid, text);

drop table if exists public.event_reminders;
drop table if exists public.event_schedule_changes;

update public.event_registrations set status = 'waitlisted', updated_at = now() where status = 'offered';
alter table public.event_registrations drop constraint if exists event_registrations_status_check;
alter table public.event_registrations add constraint event_registrations_status_check check (status in ('confirmed', 'waitlisted', 'cancelled'));
alter table public.event_registrations drop constraint if exists event_registrations_ended_reason_check;
drop index if exists public.event_registrations_news;
drop index if exists public.event_registrations_offers;
alter table public.event_registrations drop column if exists ended_at;
alter table public.event_registrations drop column if exists ended_reason;
alter table public.event_registrations drop column if exists offer_notified_at;
alter table public.event_registrations drop column if exists offer_expires_at;
alter table public.event_registrations drop column if exists offered_at;
alter table public.events drop column if exists rescheduled_at;
alter table public.events drop column if exists schedule_version;
