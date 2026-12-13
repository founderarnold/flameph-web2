-- Workshop Pilot Phase 3 (10 Dec 2026): "I want to attend" under parallel submissions. PROPOSED: not applied yet.
-- Changes ONE function, public.workshop_interest_save (from 0045). No table, column, row or permission changes.
-- Why: the local parallel test (supabase/tests/workshop-interest-parallel-tests.sh, check 7) showed that one member
-- sending several NEW cities at the same instant could slip past the 3-city limit (4 active cities). Counts per city
-- were never doubled (the unique row per member, program and city already stops that); this only closes the limit gap.
-- Fix: the save first takes a short per-member lock, so a member's saves run one after another. Everything else in
-- the function is exactly as in 0045.
-- Take a backup before applying. Undo: supabase/rollback/0047_workshop_interest_lock_undo.sql.

create or replace function public.workshop_interest_save(p_city text, p_session text, p_date date default null,
  p_venue text default null, p_program text default 'sugpuin-ai')
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); cfg jsonb := public.workshop_settings(); n int; notice bigint; region text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'pilot_off'; end if;
  if not public.workshop_member_verified(me) then raise exception 'not_verified'; end if;
  -- One save at a time per member (0047): two taps or two phones at the same moment queue here, so the 3-city check
  -- below always sees the other save. Held only until this save ends; other members never wait.
  perform pg_advisory_xact_lock(hashtextextended('workshop_interest:' || me::text, 0));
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
