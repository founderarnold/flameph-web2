-- Undo 0047: puts back workshop_interest_save exactly as 0045 made it (without the per-member lock). No data changes.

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
