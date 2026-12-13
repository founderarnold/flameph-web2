-- Workshop Pilot Phase 5 (guide step 05): Sponsor an Event page, applications, offers and kiosks. 13 Dec 2026.
-- PROPOSED: not applied to the live database. Apply BEFORE merging the pull request that uses it.
-- Additive only: new functions and one protective trigger. No table, column or row is added, changed or removed.
-- Take a backup before applying. Undo: supabase/rollback/0049_sponsor_applications_undo.sql.
-- Tests (local copy only): supabase/tests/0049-database-tests.sql.
--
-- REUSED from 0046 (not rebuilt): sponsor_applications, sponsor_offers, sponsor_status_history, event_kiosks, the
-- sponsor_pilot switches, sponsor_apply / sponsor_withdraw / sponsor_answer_offer, sponsor_set_status, event_kiosk_add,
-- sponsor_covers (coordinator scope), and the existing roles (admins = final team approval, chapter leaders = review in
-- their own chapter's cities). From 0045 / 0048: events, workshop_city_count (verified interest), workshop_covers,
-- workshop_city_coordinators.
--
-- NEW in this file:
--   1. sponsor_open_events(): the event cards on Sponsor an Event (approved date and venue, interest and confirmed counts
--      kept separate, free kiosks). Public, numbers only, empty while sponsor onboarding is off.
--   2. sponsor_mine() and sponsor_application_detail(): a sponsor sees their own applications, every offer version and
--      the status history; coordinators in scope see the same for review.
--   3. sponsor_coordinator_list(): the review list with the offer state (sent, accepted, declined) and the kiosk.
--   4. sponsor_kiosk_events(), event_kiosk_list(), event_kiosk_remove(): coordinators manage venue-approved booths for
--      events they cover. A booth that is already given to a sponsor cannot be removed.
--   5. sponsor_area_watchers(): server only, the sponsors who asked to hear when an event opens in a city.
--   6. Safer versions of sponsor_send_offer and sponsor_confirm (same names and inputs):
--      - a new offer version also closes an accepted one that is not yet confirmed, and confirmation uses only the
--        newest version, and only if the sponsor accepted that exact version;
--      - a kiosk can only be offered for a specific event; at most 30 deliverables; an end date must be in the future;
--      - an event that was cancelled or has ended cannot be confirmed.
--   7. sponsor_offers_freeze trigger: once sent, an offer's terms can never be edited (only accepted / declined /
--      withdrawn time stamps are set, once each). What the sponsor accepted is exactly what stays on record.

-- ---------------------------------------------------------------------------
-- 1. Event cards for would-be sponsors (visitors too). Published, scheduled, not yet ended. No names, no contacts.
-- ---------------------------------------------------------------------------
create or replace function public.sponsor_open_events(p_city text default null)
returns table (id uuid, slug text, type text, title text, starts_at timestamptz, ends_at timestamptz, session text,
  venue text, city text, province text, city_code text, interested int, confirmed_seats int, capacity int, kiosks_free int)
language sql stable security definer set search_path = public as $$
  select e.id, e.slug, e.type, e.title, e.starts_at, e.ends_at, e.session, e.venue, e.city, e.province, e.city_code,
    case when e.program_key is not null and e.city_code is not null then public.workshop_city_count(e.program_key, e.city_code) end,
    (select count(*)::int from public.event_registrations r where r.event_id = e.id and r.status = 'confirmed'),
    e.capacity,
    case when public.sponsor_flag('kiosks') then
      (select count(*)::int from public.event_kiosks k where k.event_id = e.id and k.venue_approved and k.application_id is null) end
  from public.events e
  where public.sponsor_flag('sponsor_onboarding') and e.published and e.status = 'scheduled'
    and coalesce(e.ends_at, e.starts_at) >= now() and e.type <> 'webinar'
    and (p_city is null or e.city_code = p_city)
  order by e.starts_at
  limit 60;
$$;
revoke all on function public.sponsor_open_events(text) from public;
grant execute on function public.sponsor_open_events(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. A sponsor's own applications, and one application in full (sponsor or coordinator in scope).
-- ---------------------------------------------------------------------------
create or replace function public.sponsor_mine()
returns table (id uuid, kind text, status text, tier text, business_name text, event_id uuid, event_title text,
  event_slug text, event_type text, event_starts_at timestamptz, event_status text, city_code text, offer_state text,
  kiosk_label text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.kind, a.status, a.tier, b.name, a.event_id, e.title, e.slug, e.type, e.starts_at, e.status,
    coalesce(a.city_code, e.city_code),
    (select case when o.accepted_at is not null then 'accepted' when o.declined_at is not null then 'declined'
                 when o.withdrawn_at is not null then 'withdrawn' else 'waiting' end
     from public.sponsor_offers o where o.application_id = a.id order by o.version desc limit 1),
    k.label, a.created_at, a.updated_at
  from public.sponsor_applications a join public.businesses b on b.id = a.business_id
  left join public.events e on e.id = a.event_id
  left join public.event_kiosks k on k.application_id = a.id
  where a.applicant_id = auth.uid()
  order by a.created_at desc
  limit 100;
$$;
revoke all on function public.sponsor_mine() from public, anon;
grant execute on function public.sponsor_mine() to authenticated;

-- Everything about one application, as one JSON object. The sponsor sees their own (no staff ids); a coordinator in
-- scope or an admin sees it too, with what they may do next ("can"). Anyone else: not_allowed.
create or replace function public.sponsor_application_detail(p_app uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a record; staff boolean; mine boolean; admin boolean := public.is_admin(); latest record; out jsonb;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  select * into a from public.sponsor_applications where id = p_app;
  if a.id is null then raise exception 'not_allowed'; end if;
  mine := a.applicant_id = auth.uid();
  staff := public.has_role(array['super_admin','admin','chapter_leader']) and public.sponsor_covers(p_app);
  if not (mine or staff) then raise exception 'not_allowed'; end if;
  select * into latest from public.sponsor_offers where application_id = p_app order by version desc limit 1;
  select jsonb_build_object(
    'application', jsonb_build_object('id', a.id, 'kind', a.kind, 'status', a.status, 'tier', a.tier,
      'contribution', a.contribution, 'contribution_note', a.contribution_note, 'promo_item', a.promo_item,
      'promo_url', a.promo_url, 'needs_booth', a.needs_booth, 'needs_sampling', a.needs_sampling,
      'needs_selling', a.needs_selling, 'needs_power', a.needs_power, 'contact_name', a.contact_name,
      'contact_phone', a.contact_phone, 'contact_email', a.contact_email, 'city_code', coalesce(a.city_code, e.city_code),
      'created_at', a.created_at, 'updated_at', a.updated_at, 'confirmed_at', a.confirmed_at, 'mine', mine),
    'business', jsonb_build_object('id', b.id, 'name', b.name, 'slug', b.slug, 'city', b.city, 'province', b.province,
      'sector', b.sector, 'public', public.business_is_public(b.id)),
    'event', case when e.id is null then null else jsonb_build_object('id', e.id, 'slug', e.slug, 'type', e.type,
      'title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'session', e.session, 'venue', e.venue,
      'city', e.city, 'province', e.province, 'status', e.status, 'published', e.published) end,
    'kiosk', case when k.id is null then null else jsonb_build_object('id', k.id, 'label', k.label, 'map_url', k.map_url,
      'allows_sampling', k.allows_sampling, 'allows_selling', k.allows_selling, 'has_power', k.has_power) end,
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'version', o.version, 'tier', o.tier,
        'cash_centavos', o.cash_centavos, 'in_kind_terms', o.in_kind_terms, 'deliverables', o.deliverables,
        'kiosk_included', o.kiosk_included, 'reschedule_terms', o.reschedule_terms, 'cancellation_terms', o.cancellation_terms,
        'terms_hash', o.terms_hash, 'sent_at', o.sent_at, 'expires_at', o.expires_at, 'accepted_at', o.accepted_at,
        'declined_at', o.declined_at, 'withdrawn_at', o.withdrawn_at) order by o.version desc)
      from public.sponsor_offers o where o.application_id = a.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status, 'note', h.note,
        'at', h.created_at, 'by_staff', h.actor_id is distinct from a.applicant_id) order by h.id)
      from public.sponsor_status_history h where h.application_id = a.id), '[]'::jsonb),
    'can', jsonb_build_object(
      'review', staff and a.status = 'applied',
      'decline', staff and a.status in ('applied', 'under_review'),
      'offer', staff and a.status in ('under_review', 'offer_sent'),
      'confirm', staff and admin and a.status = 'offer_sent' and latest.accepted_at is not null and latest.withdrawn_at is null,
      'deliver', staff and a.status = 'confirmed',
      'cancel', staff and admin and a.status in ('under_review', 'offer_sent', 'confirmed'),
      'withdraw', mine and a.status in ('applied', 'under_review', 'offer_sent'),
      'answer', mine and a.status = 'offer_sent' and latest.id is not null and latest.accepted_at is null
                and latest.declined_at is null and latest.withdrawn_at is null
                and (latest.expires_at is null or latest.expires_at > now())))
  into out
  from public.businesses b
  left join public.events e on e.id = a.event_id
  left join public.event_kiosks k on k.application_id = a.id
  where b.id = a.business_id;
  return out;
end $$;
revoke all on function public.sponsor_application_detail(uuid) from public, anon;
grant execute on function public.sponsor_application_detail(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Coordinator review list (admins: all; chapter leaders: their chapter's cities and events). Includes contacts,
--    which only these people see.
-- ---------------------------------------------------------------------------
create or replace function public.sponsor_coordinator_list(p_status text default null)
returns table (id uuid, kind text, status text, tier text, contribution text, business_name text, event_id uuid,
  event_title text, event_starts_at timestamptz, city_code text, needs_booth boolean, needs_sampling boolean,
  needs_selling boolean, needs_power boolean, contact_name text, offer_version int, offer_state text, kiosk_label text,
  created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_role(array['super_admin','admin','chapter_leader']) then raise exception 'not_allowed'; end if;
  return query
  select a.id, a.kind, a.status, a.tier, a.contribution, b.name, a.event_id, e.title, e.starts_at,
    coalesce(a.city_code, e.city_code), a.needs_booth, a.needs_sampling, a.needs_selling, a.needs_power, a.contact_name,
    o.version, case when o.id is null then null when o.accepted_at is not null then 'accepted' when o.declined_at is not null then 'declined'
                    when o.withdrawn_at is not null then 'withdrawn' else 'waiting' end,
    k.label, a.created_at, a.updated_at
  from public.sponsor_applications a join public.businesses b on b.id = a.business_id
  left join public.events e on e.id = a.event_id
  left join public.event_kiosks k on k.application_id = a.id
  left join lateral (select * from public.sponsor_offers o2 where o2.application_id = a.id order by o2.version desc limit 1) o on true
  where (p_status is null or a.status = p_status) and public.sponsor_covers(a.id)
  order by case a.status when 'applied' then 0 when 'offer_sent' then 1 when 'under_review' then 2 when 'confirmed' then 3 else 4 end,
    a.created_at desc
  limit 500;
end $$;
revoke all on function public.sponsor_coordinator_list(text) from public, anon;
grant execute on function public.sponsor_coordinator_list(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Kiosks: the events a coordinator covers, the booths of one event, and removing an unassigned booth.
-- ---------------------------------------------------------------------------
create or replace function public.sponsor_event_covered(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.events e where e.id = p_event
    and ((e.city_code is not null and public.workshop_covers(e.city_code)) or e.chapter_id in (select public.my_chapter_ids())));
$$;
revoke all on function public.sponsor_event_covered(uuid) from public, anon;
grant execute on function public.sponsor_event_covered(uuid) to authenticated;

create or replace function public.sponsor_kiosk_events()
returns table (id uuid, slug text, type text, title text, starts_at timestamptz, venue text, city text, province text,
  kiosks int, kiosks_free int, kiosks_given int)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_role(array['super_admin','admin','chapter_leader']) then raise exception 'not_allowed'; end if;
  return query
  select e.id, e.slug, e.type, e.title, e.starts_at, e.venue, e.city, e.province,
    (select count(*)::int from public.event_kiosks k where k.event_id = e.id),
    (select count(*)::int from public.event_kiosks k where k.event_id = e.id and k.venue_approved and k.application_id is null),
    (select count(*)::int from public.event_kiosks k where k.event_id = e.id and k.application_id is not null)
  from public.events e
  where e.published and e.status = 'scheduled' and coalesce(e.ends_at, e.starts_at) >= now() - interval '1 day'
    and public.sponsor_event_covered(e.id)
  order by e.starts_at limit 200;
end $$;
revoke all on function public.sponsor_kiosk_events() from public, anon;
grant execute on function public.sponsor_kiosk_events() to authenticated;

create or replace function public.event_kiosk_list(p_event uuid)
returns table (id uuid, label text, venue_approved boolean, allows_sampling boolean, allows_selling boolean,
  has_power boolean, map_url text, application_id uuid, business_name text, allocated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.sponsor_event_covered(p_event) then raise exception 'not_allowed'; end if;
  return query
  select k.id, k.label, k.venue_approved, k.allows_sampling, k.allows_selling, k.has_power, k.map_url, k.application_id,
    b.name, k.allocated_at
  from public.event_kiosks k
  left join public.sponsor_applications a on a.id = k.application_id
  left join public.businesses b on b.id = a.business_id
  where k.event_id = p_event
  order by length(k.label), k.label;
end $$;
revoke all on function public.event_kiosk_list(uuid) from public, anon;
grant execute on function public.event_kiosk_list(uuid) to authenticated;

create or replace function public.event_kiosk_remove(p_kiosk uuid) returns void
language plpgsql security definer set search_path = public as $$
declare k record;
begin
  select * into k from public.event_kiosks where id = p_kiosk for update;
  if auth.uid() is null or k.id is null or not public.sponsor_event_covered(k.event_id) then raise exception 'not_allowed'; end if;
  if k.application_id is not null then raise exception 'kiosk_given'; end if;
  delete from public.event_kiosks where id = p_kiosk;
end $$;
revoke all on function public.event_kiosk_remove(uuid) from public, anon;
grant execute on function public.event_kiosk_remove(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Server only: sponsors who asked "notify me when an event opens in my area" for this city, still open.
-- ---------------------------------------------------------------------------
create or replace function public.sponsor_area_watchers(p_city text)
returns table (application_id uuid, applicant_id uuid, business_name text)
language sql stable security definer set search_path = public as $$
  select a.id, a.applicant_id, b.name from public.sponsor_applications a join public.businesses b on b.id = a.business_id
  where a.kind = 'area' and a.city_code = p_city and a.status in ('applied', 'under_review', 'offer_sent', 'confirmed');
$$;
revoke all on function public.sponsor_area_watchers(text) from public, anon, authenticated;
grant execute on function public.sponsor_area_watchers(text) to service_role;

-- ---------------------------------------------------------------------------
-- 6a. Send an offer (same name and inputs as 0046). A new version closes any open offer AND any accepted offer that is
--     not yet confirmed, so final approval can only ever use the newest version the sponsor accepted.
-- ---------------------------------------------------------------------------
create or replace function public.sponsor_send_offer(p_app uuid, p_tier text, p_reschedule_terms text, p_cancellation_terms text,
  p_cash_centavos bigint default null, p_in_kind_terms text default null, p_deliverables jsonb default '[]'::jsonb,
  p_kiosk boolean default false, p_expires timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a record; v int; oid uuid; d jsonb := coalesce(p_deliverables, '[]'::jsonb);
begin
  if auth.uid() is null or not public.sponsor_covers(p_app) then raise exception 'not_allowed'; end if;
  select * into a from public.sponsor_applications where id = p_app for update;
  if a.status not in ('under_review', 'offer_sent') then raise exception 'bad_status'; end if;
  if p_cash_centavos is null and nullif(btrim(coalesce(p_in_kind_terms, '')), '') is null then raise exception 'bad_input'; end if;
  if jsonb_typeof(d) <> 'array' or jsonb_array_length(d) > 30
     or exists (select 1 from jsonb_array_elements(d) x where jsonb_typeof(x) <> 'object') then raise exception 'bad_input'; end if;
  if coalesce(p_kiosk, false) and a.event_id is null then raise exception 'kiosk_needs_event'; end if;
  if p_expires is not null and p_expires <= now() then raise exception 'bad_date'; end if;
  update public.sponsor_offers set withdrawn_at = now()
  where application_id = p_app and declined_at is null and withdrawn_at is null;
  select coalesce(max(version), 0) + 1 into v from public.sponsor_offers where application_id = p_app;
  insert into public.sponsor_offers (application_id, version, tier, cash_centavos, in_kind_terms, deliverables, kiosk_included,
    reschedule_terms, cancellation_terms, terms_hash, sent_by, expires_at)
  values (p_app, v, p_tier, p_cash_centavos, nullif(btrim(coalesce(p_in_kind_terms, '')), ''), d, coalesce(p_kiosk, false),
    btrim(p_reschedule_terms), btrim(p_cancellation_terms),
    md5(concat_ws('|', v, p_tier, p_cash_centavos, nullif(btrim(coalesce(p_in_kind_terms, '')), ''), d::text, coalesce(p_kiosk, false),
                  btrim(p_reschedule_terms), btrim(p_cancellation_terms))),
    auth.uid(), p_expires)
  returning id into oid;
  update public.sponsor_applications set status = 'offer_sent', reviewed_by = auth.uid(), updated_at = now() where id = p_app;
  perform public.sponsor_log(p_app, a.status, 'offer_sent', 'offer v' || v);
  return oid;
end $$;
revoke all on function public.sponsor_send_offer(uuid, text, text, text, bigint, text, jsonb, boolean, timestamptz) from public, anon;
grant execute on function public.sponsor_send_offer(uuid, text, text, text, bigint, text, jsonb, boolean, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 6b. Final team approval (admins only, same name and inputs as 0046). Only the NEWEST offer counts, and only if the
--     sponsor accepted that exact version. A kiosk in the offer is given in this same step: one free venue-approved booth
--     that fits the sponsor's needs, locked so two confirmations at once can never get the same booth.
-- ---------------------------------------------------------------------------
create or replace function public.sponsor_confirm(p_app uuid, p_kiosk uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a record; o record; e record; kid uuid; klabel text;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_allowed'; end if;
  select * into a from public.sponsor_applications where id = p_app for update;
  if a.id is null or a.status <> 'offer_sent' then raise exception 'bad_status'; end if;
  select * into o from public.sponsor_offers where application_id = p_app order by version desc limit 1;
  if o.id is null or o.accepted_at is null or o.withdrawn_at is not null then raise exception 'offer_not_accepted'; end if;
  if a.event_id is not null then
    select * into e from public.events where id = a.event_id;
    if e.id is null or e.status <> 'scheduled' or coalesce(e.ends_at, e.starts_at) < now() then raise exception 'event_closed'; end if;
  end if;
  if o.kiosk_included then
    if a.event_id is null then raise exception 'no_event'; end if;
    update public.event_kiosks k set application_id = p_app, allocated_at = now()
    where k.id = (select k2.id from public.event_kiosks k2
                  where k2.event_id = a.event_id and k2.venue_approved and k2.application_id is null
                    and (p_kiosk is null or k2.id = p_kiosk)
                    and (not a.needs_sampling or k2.allows_sampling) and (not a.needs_selling or k2.allows_selling)
                    and (not a.needs_power or k2.has_power)
                  order by length(k2.label), k2.label limit 1 for update skip locked)
      and k.application_id is null
    returning k.id, k.label into kid, klabel;
    if kid is null then raise exception 'no_kiosk_free'; end if;
  end if;
  update public.sponsor_applications set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now(), updated_at = now() where id = p_app;
  perform public.sponsor_log(p_app, 'offer_sent', 'confirmed',
    'offer v' || o.version || case when kid is null then '' else ', kiosk ' || klabel end);
  return jsonb_build_object('kiosk_id', kid, 'kiosk', klabel, 'offer_version', o.version);
end $$;
revoke all on function public.sponsor_confirm(uuid, uuid) from public, anon;
grant execute on function public.sponsor_confirm(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. An offer's terms never change after it is sent. Only the answer time stamps may be set, once each.
-- ---------------------------------------------------------------------------
create or replace function public.sponsor_offers_freeze() returns trigger
language plpgsql as $$
begin
  if (new.application_id, new.version, new.tier, new.cash_centavos, new.in_kind_terms, new.deliverables, new.kiosk_included,
      new.reschedule_terms, new.cancellation_terms, new.terms_hash, new.sent_by, new.sent_at, new.expires_at)
     is distinct from
     (old.application_id, old.version, old.tier, old.cash_centavos, old.in_kind_terms, old.deliverables, old.kiosk_included,
      old.reschedule_terms, old.cancellation_terms, old.terms_hash, old.sent_by, old.sent_at, old.expires_at)
     or (old.accepted_at is not null and new.accepted_at is distinct from old.accepted_at)
     or (old.accepted_by is not null and new.accepted_by is distinct from old.accepted_by)
     or (old.declined_at is not null and new.declined_at is distinct from old.declined_at)
     or (old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at) then
    raise exception 'offer_frozen';
  end if;
  return new;
end $$;
drop trigger if exists sponsor_offers_freeze on public.sponsor_offers;
create trigger sponsor_offers_freeze before update on public.sponsor_offers for each row execute function public.sponsor_offers_freeze();
