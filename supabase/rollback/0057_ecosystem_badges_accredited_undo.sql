-- Undo for 0057_ecosystem_badges_accredited.sql. Puts back the 0025 badge answer (no accredited or partner_roles).
-- Nothing is deleted: partner_profiles and the audit log are untouched. Deploy the website code from before 0057
-- first (or together): the newer route reads the two fields but works without them (they show as not accredited).

begin;
drop function if exists public.ecosystem_badges(text, uuid[]);
-- The 0025 version (copied from supabase/migrations/0025_ecosystem_sso_badges.sql).
create function public.ecosystem_badges(p_client text, p_subs uuid[])
returns table (sub uuid, shown boolean, verified boolean, badge_level text, counted int, categories jsonb, member_since text)
language plpgsql security definer set search_path = public as $$
declare
  l record;
  rep record;
  why text;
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
      perform public.ecosystem_log(p_client, l.user_id, 'badge_check', array['verified', 'badge_level', 'counted', 'categories', 'member_since'], 'shown');
      sub := l.sub; shown := true; verified := coalesce(rep.vetted, false); badge_level := public.badge_level_for(rep.counted);
      counted := rep.counted; categories := coalesce(rep.categories, '{}'::jsonb); member_since := to_char(l.created_at, 'YYYY-MM');
    else
      perform public.ecosystem_log(p_client, l.user_id, 'badge_check', '{}', 'hidden', why);
      sub := l.sub; shown := false; verified := null; badge_level := null; counted := null; categories := null; member_since := null;
    end if;
    return next;
  end loop;
end $$;
revoke all on function public.ecosystem_badges(text, uuid[]) from public, anon, authenticated;
grant execute on function public.ecosystem_badges(text, uuid[]) to service_role;
commit;
