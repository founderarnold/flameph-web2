-- 0057: the badge answer also says whether a member is a FLAME PH accredited partner, and in which roles.
--
-- Why: NegosyoDepot shows "FLAME PH accredited partner" on a supplier profile only when FLAME PH says so. It never
-- grants accreditation itself. Until now ecosystem_badges() (0025) had no way to say it.
--
-- What changes:
--   ecosystem_badges() returns two more fields, accredited (true/false) and partner_roles (supplier,
--   service_provider, toll_manufacturer). Accredited = a partner_profiles row (0031) with status 'accredited'.
--   A suspended partner is reported as not accredited, with no roles.
--   The two fields go out only when the badge is shown: the same switch, consent 3, consent 2, active account,
--   3 months and 1+ counted record. A hidden badge still sends nothing beyond { sub, shown: false }.
--   The audit log lists the two new fields for every shown badge.
-- Nothing else changes: same limits (50 codes, only codes linked to that site), same grants (service_role only).
-- Additive and reversible: supabase/rollback/0057_ecosystem_badges_accredited_undo.sql puts the 0025 function back.

begin;

-- The return shape changes, so the function is dropped and made again in the same step (no gap for callers).
drop function if exists public.ecosystem_badges(text, uuid[]);

create function public.ecosystem_badges(p_client text, p_subs uuid[])
returns table (sub uuid, shown boolean, verified boolean, badge_level text, counted int, categories jsonb, member_since text,
               accredited boolean, partner_roles text[])
language plpgsql security definer set search_path = public as $$
declare
  l record;
  rep record;
  why text;
  roles_now text[];
  on_switch boolean := public.ecosystem_switch('badges');
begin
  if p_client is null or p_client !~ '^[a-z]{3,20}$' or p_client = 'flameph' then raise exception 'bad_client'; end if;
  if coalesce(cardinality(p_subs), 0) > 50 then raise exception 'too_many'; end if;
  for l in
    select e.sub, e.user_id, p.status, p.created_at
    from public.ecosystem_links e join public.profiles p on p.id = e.user_id
    where e.client = p_client and e.sub = any(coalesce(p_subs, '{}'))
  loop
    why := case
      when not on_switch then 'switch_off'
      when l.status <> 'active' then 'not_active'
      when not public.has_consent(l.user_id, 'ecosystem_badge') then 'consent_off'
      when not public.has_consent(l.user_id, 'records') then 'records_consent_off'
      when l.created_at > now() - interval '3 months' then 'under_3_months'
      else null end;
    rep := null;
    if why is null then
      select r.* into rep from public.member_reputation(l.user_id) r;
      if rep is null or coalesce(rep.counted, 0) < 1 then why := 'no_counted_records'; end if;
    end if;
    if why is null then
      roles_now := (select pp.categories from public.partner_profiles pp where pp.user_id = l.user_id and pp.status = 'accredited');
      perform public.ecosystem_log(p_client, l.user_id, 'badge_check',
        array['verified', 'badge_level', 'counted', 'categories', 'member_since', 'accredited', 'partner_roles'], 'shown');
      sub := l.sub; shown := true; verified := coalesce(rep.vetted, false); badge_level := public.badge_level_for(rep.counted);
      counted := rep.counted; categories := coalesce(rep.categories, '{}'::jsonb); member_since := to_char(l.created_at, 'YYYY-MM');
      accredited := roles_now is not null; partner_roles := coalesce(roles_now, '{}');
    else
      perform public.ecosystem_log(p_client, l.user_id, 'badge_check', '{}', 'hidden', why);
      sub := l.sub; shown := false; verified := null; badge_level := null; counted := null; categories := null; member_since := null;
      accredited := null; partner_roles := null;
    end if;
    return next;
  end loop;
end $$;
revoke all on function public.ecosystem_badges(text, uuid[]) from public, anon, authenticated;
grant execute on function public.ecosystem_badges(text, uuid[]) to service_role;

commit;
