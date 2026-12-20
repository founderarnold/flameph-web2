-- Undo for 0059_ecosystem_points.sql. Run only if the owner asks to take NegosyoDepot points back out. Take a backup first.
-- member_points() goes back to 0022's rules, so points from NegosyoDepot stop counting in balances at once.
-- The ecosystem_point_events table and its rows are KEPT (nothing is deleted); with the functions gone nothing writes to
-- it. Log rows that say 'point_event' or 'points_check' are kept too, so the log's purpose list keeps those values.

begin;
update public.settings set value = value || '{"points": false}'::jsonb where key = 'ecosystem';

create or replace function public.member_points(uid uuid default auth.uid()) returns table (earned bigint, spent bigint, balance bigint)
language sql stable security definer set search_path = public as $$
  with e as (
    select
      (select count(*) from public.profiles p join auth.users u on u.id = p.id where p.referred_by = uid and u.email_confirmed_at is not null) * 50
    + (select count(*) from public.business_reviews where user_id = uid) * 10
    + (select count(*) from public.event_registrations where user_id = uid) * 20
    + (select count(*) from public.member_milestones where user_id = uid) * 15
    + (select count(*) from public.deal_participants where user_id = uid) * 10
    + coalesce((select r.counted from public.member_reputation(uid) r), 0) * 20 as earned
  ), s as (
    select coalesce(sum(points),0) as spent from public.reward_redemptions where user_id = uid and status <> 'cancelled'
  )
  select e.earned, s.spent, e.earned - s.spent from e, s
  where uid = auth.uid() or public.is_admin();
$$;
grant execute on function public.member_points(uuid) to authenticated;

drop function if exists public.member_points_raw(uuid);
drop function if exists public.ecosystem_point_void(text, text);
drop function if exists public.ecosystem_point_event(text, text, uuid, text, text);
drop function if exists public.ecosystem_point_award(text, text, uuid, text, text);
commit;
