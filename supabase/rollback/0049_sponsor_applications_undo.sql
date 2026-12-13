-- Undo for 0049_sponsor_applications.sql. Run in one transaction, after a backup.
--
-- NORMAL ROLLBACK = switches off. In Admin > Settings turn "Sponsor onboarding" and "Kiosks" off. The Sponsor an Event
-- page goes back to exactly how it was, nobody can apply, and every application, offer, kiosk and history row is kept.
--
-- FULL UNDO (below) removes only what 0049 added and puts back the 0046 versions of sponsor_send_offer and
-- sponsor_confirm. It deletes no row of data. Run it only if the new code has been taken off the live site first.
begin;
drop trigger if exists sponsor_offers_freeze on public.sponsor_offers;
drop function if exists public.sponsor_offers_freeze();
drop function if exists public.sponsor_area_watchers(text);
drop function if exists public.event_kiosk_remove(uuid);
drop function if exists public.event_kiosk_list(uuid);
drop function if exists public.sponsor_kiosk_events();
drop function if exists public.sponsor_event_covered(uuid);
drop function if exists public.sponsor_coordinator_list(text);
drop function if exists public.sponsor_application_detail(uuid);
drop function if exists public.sponsor_mine();
drop function if exists public.sponsor_open_events(text);

-- The 0046 versions, unchanged.
create or replace function public.sponsor_send_offer(p_app uuid, p_tier text, p_reschedule_terms text, p_cancellation_terms text,
  p_cash_centavos bigint default null, p_in_kind_terms text default null, p_deliverables jsonb default '[]'::jsonb,
  p_kiosk boolean default false, p_expires timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a record; v int; oid uuid;
begin
  if auth.uid() is null or not public.sponsor_covers(p_app) then raise exception 'not_allowed'; end if;
  select * into a from public.sponsor_applications where id = p_app for update;
  if a.status not in ('under_review', 'offer_sent') then raise exception 'bad_status'; end if;
  if p_cash_centavos is null and nullif(btrim(coalesce(p_in_kind_terms, '')), '') is null then raise exception 'bad_input'; end if;
  update public.sponsor_offers set withdrawn_at = now() where application_id = p_app and accepted_at is null and declined_at is null and withdrawn_at is null;
  select coalesce(max(version), 0) + 1 into v from public.sponsor_offers where application_id = p_app;
  insert into public.sponsor_offers (application_id, version, tier, cash_centavos, in_kind_terms, deliverables, kiosk_included,
    reschedule_terms, cancellation_terms, terms_hash, sent_by, expires_at)
  values (p_app, v, p_tier, p_cash_centavos, p_in_kind_terms, coalesce(p_deliverables, '[]'::jsonb), coalesce(p_kiosk, false),
    p_reschedule_terms, p_cancellation_terms,
    md5(concat_ws('|', v, p_tier, p_cash_centavos, p_in_kind_terms, coalesce(p_deliverables, '[]'::jsonb)::text, coalesce(p_kiosk, false),
                  p_reschedule_terms, p_cancellation_terms)),
    auth.uid(), p_expires)
  returning id into oid;
  update public.sponsor_applications set status = 'offer_sent', reviewed_by = auth.uid(), updated_at = now() where id = p_app;
  perform public.sponsor_log(p_app, a.status, 'offer_sent', 'offer v' || v);
  return oid;
end $$;
revoke all on function public.sponsor_send_offer(uuid, text, text, text, bigint, text, jsonb, boolean, timestamptz) from public, anon;
grant execute on function public.sponsor_send_offer(uuid, text, text, text, bigint, text, jsonb, boolean, timestamptz) to authenticated;
create or replace function public.sponsor_confirm(p_app uuid, p_kiosk uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a record; o record; kid uuid; klabel text;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_allowed'; end if;
  select * into a from public.sponsor_applications where id = p_app for update;
  if a.status <> 'offer_sent' then raise exception 'bad_status'; end if;
  select * into o from public.sponsor_offers where application_id = p_app and accepted_at is not null and withdrawn_at is null
  order by version desc limit 1;
  if o.id is null then raise exception 'offer_not_accepted'; end if;
  if o.kiosk_included then
    if a.event_id is null then raise exception 'no_event'; end if;
    update public.event_kiosks k set application_id = p_app, allocated_at = now()
    where k.id = (select k2.id from public.event_kiosks k2
                  where k2.event_id = a.event_id and k2.venue_approved and k2.application_id is null
                    and (p_kiosk is null or k2.id = p_kiosk)
                    and (not a.needs_sampling or k2.allows_sampling) and (not a.needs_selling or k2.allows_selling)
                    and (not a.needs_power or k2.has_power)
                  order by k2.label limit 1 for update skip locked)
      and k.application_id is null
    returning k.id, k.label into kid, klabel;
    if kid is null then raise exception 'no_kiosk_free'; end if;
  end if;
  update public.sponsor_applications set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now(), updated_at = now() where id = p_app;
  perform public.sponsor_log(p_app, 'offer_sent', 'confirmed', case when kid is null then null else 'kiosk ' || klabel end);
  return jsonb_build_object('kiosk_id', kid, 'kiosk', klabel);
end $$;
revoke all on function public.sponsor_confirm(uuid, uuid) from public, anon;
grant execute on function public.sponsor_confirm(uuid, uuid) to authenticated;
commit;
