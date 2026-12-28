-- 0080: Phase 7 Step 15, piece 1. Rules for video calls and group calls for PAID members (owner, 28 Dec 2026:
-- "Approve tier rules: paid, up to 5 people, 30 min calls (60 for Pro and Champion), monthly minutes as in the table,
-- use Cloudflare." and "Monthly group-call cap is ₱500. I will create the account myself.").
--
-- Only ADDS rules. Nothing is deleted or renamed; no chat, message or call row is touched. Nothing changes for members:
-- the Video calls and Group calls switches stay OFF (their saved value is not touched), and there is no video or group
-- call screen yet (that comes in the next piece, with the owner's Cloudflare Realtime app).
--
--   1. A public settings row "paid_call_rules": which tiers count as paid, up to 5 people, the longest call per tier
--      (30 minutes; 60 for Pro and Champion), the monthly minutes per tier (120/240/360/480/600), at most 5 video or
--      group calls started a day, and "camera starts off". Numbers only, no secrets.
--   2. profiles.paid_until: when a paid tier ends (empty = no end date). Only the admin side can change it, like the
--      tier itself. After that date the member counts as Free again, automatically.
--   3. member_paid_tier(): the member's tier if it is a paid tier, their account is active and paid_until hasn't
--      passed; otherwise nothing.
--   4. The two switches get their own choices: Off, Pilot (pilot list AND paid), or Paid members (every paid member,
--      automatically, with no sign-up). "Everyone" is never possible for these two: a saved "everyone" reads as
--      "Paid members". This lifts the 0074 lock, but both switches are still saved as Off.
--   5. Who may start or answer a video call: the person who STARTS the call must be paid; the person called may be on
--      Free. The starter's monthly minutes and daily starts are checked when the call starts.
--      New answers: not_paid, minutes_used_up, daily_limit.
--   6. my_call_allowance(): the signed-in member's own allowance (tier, limits, minutes used this month in Philippine
--      time, calls started today), for the screen.
--   7. The time limit: a connected video call that has run past the starter's limit is ended with the new reason
--      "time_limit", counted at exactly the limit.
--
-- Undo: supabase/rollback/0080_paid_call_rules_undo.sql. Tests (local copy only): supabase/tests/0080-database-tests.sql.

begin;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The rules the owner approved.
-- ---------------------------------------------------------------------------------------------------------------
insert into public.settings (key, value, is_public)
values ('paid_call_rules', jsonb_build_object(
  'version', 1,
  'paid_tiers', jsonb_build_array('starter', 'micro', 'neo', 'pro', 'champion'),
  'max_people', 5,
  'call_minutes', jsonb_build_object('starter', 30, 'micro', 30, 'neo', 30, 'pro', 60, 'champion', 60),
  'monthly_minutes', jsonb_build_object('starter', 120, 'micro', 240, 'neo', 360, 'pro', 480, 'champion', 600),
  'daily_starts', 5,
  'camera_starts_off', true), true)
on conflict (key) do nothing;

-- A number from the rules, or the given fallback when it's missing or not a sensible whole number.
create or replace function public.paid_call_rule(p_path text[], p_fallback int) returns int
language sql stable security definer set search_path = public as $$
  select case when x ~ '^[0-9]{1,5}$' then x::int else p_fallback end
  from (select (select s.value #>> p_path from public.settings s where s.key = 'paid_call_rules') as x) r;
$$;
revoke all on function public.paid_call_rule(text[], int) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. When a paid tier ends.
-- ---------------------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists paid_until timestamptz;

create or replace function public.protect_paid_until() returns trigger
language plpgsql as $$
begin
  if not public.is_trusted() then new.paid_until = old.paid_until; end if;
  return new;
end $$;
revoke all on function public.protect_paid_until() from public, anon, authenticated;
drop trigger if exists protect_paid_until on public.profiles;
create trigger protect_paid_until before update on public.profiles for each row execute function public.protect_paid_until();

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Is this member paid right now?
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.member_paid_tier(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select p.tier from public.profiles p
   where p.id = p_user and p.status = 'active'
     and (p.paid_until is null or p.paid_until > now())
     and coalesce((select s.value -> 'paid_tiers' from public.settings s where s.key = 'paid_call_rules'), '[]'::jsonb) ? p.tier;
$$;
revoke all on function public.member_paid_tier(uuid) from public, anon, authenticated;

-- The longest call (minutes) and monthly minutes for a person's paid tier (the smallest numbers when not paid now).
create or replace function public.paid_call_minutes(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(public.paid_call_rule(array['call_minutes', public.member_paid_tier(p_user)], null), 30);
$$;
revoke all on function public.paid_call_minutes(uuid) from public, anon, authenticated;

create or replace function public.paid_monthly_minutes(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when public.member_paid_tier(p_user) is null then 0
    else coalesce(public.paid_call_rule(array['monthly_minutes', public.member_paid_tier(p_user)], null), 0) end;
$$;
revoke all on function public.paid_monthly_minutes(uuid) from public, anon, authenticated;

-- Minutes this person's video calls have used this month (Philippine time), counted by call length (not times the
-- number of people), rounded up to whole minutes. A call still going counts up to now.
create or replace function public.paid_minutes_used(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(ceil(greatest(0, extract(epoch from (coalesce(k.ended_at, now()) - k.answered_at))) / 60.0)), 0)::int
    from public.calls k
   where k.caller_id = p_user and k.kind = 'video' and k.answered_at is not null
     and k.answered_at >= (date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila');
$$;
revoke all on function public.paid_minutes_used(uuid) from public, anon, authenticated;

create or replace function public.paid_starts_today(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.calls k
   where k.caller_id = p_user and k.kind = 'video'
     and k.started_at >= (date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila');
$$;
revoke all on function public.paid_starts_today(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The switches: Off, Pilot (pilot list and paid) or Paid members for video and group calls.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.chat_switch_mode(p_name text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_name in ('video_calls', 'group_calls') then
      case when v in ('off', 'pilot', 'paid') then v when v = 'everyone' then 'paid' else 'off' end
    when v in ('off', 'pilot', 'everyone') then v
    when p_name in ('metrics', 'voice_calls', 'call_relay') then 'off'
    else 'everyone' end
  from (select (select s.value ->> p_name from public.settings s where s.key = 'chat_switches') as v) x;
$$;
revoke all on function public.chat_switch_mode(text) from public;
grant execute on function public.chat_switch_mode(text) to anon, authenticated, service_role;

create or replace function public.chat_switch_on(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.chat_switch_mode(p_name)
    when 'everyone' then true
    when 'paid' then public.member_paid_tier(auth.uid()) is not null
    when 'pilot' then exists (select 1 from public.chat_pilot_members p where p.user_id = auth.uid() and p.removed_at is null)
      and (p_name not in ('video_calls', 'group_calls') or public.member_paid_tier(auth.uid()) is not null)
    else false end;
$$;
revoke all on function public.chat_switch_on(text) from public, anon;
grant execute on function public.chat_switch_on(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Who may call. call_permission_as() is the 0075 check with two additions for video: the STARTER must be paid,
--    and, when starting, the starter's monthly minutes and daily starts. call_permission() keeps its name and answers.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.call_permission_as(p_conversation uuid, p_kind text, p_starter uuid, p_starting boolean)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  other uuid;
  sw text := case p_kind when 'voice' then 'voice_calls' when 'video' then 'video_calls' end;
  mode text;
begin
  if me is null then return 'not_signed_in'; end if;
  if sw is null then return 'calls_off'; end if;

  -- 1. The switch (and the pilot list while it is on "Pilot only").
  select * into c from public.conversations where id = p_conversation;
  if found and me in (c.member_a, c.member_b) then
    other := case when me = c.member_a then c.member_b else c.member_a end;
  end if;
  mode := public.chat_switch_mode(sw);
  if mode = 'off' then return 'calls_off'; end if;
  if mode = 'pilot' and not exists (select 1 from public.chat_pilot_members p where p.user_id = me and p.removed_at is null) then
    return 'not_in_pilot';
  end if;
  -- 1b. Video: the person who starts the call must be on a paid tier (the person called may be on Free).
  if p_kind = 'video' and public.member_paid_tier(p_starter) is null then return 'not_paid'; end if;

  -- 2. The chat: only one of its two people may call the other.
  if other is null then return 'not_in_chat'; end if;
  if mode = 'pilot' and not exists (select 1 from public.chat_pilot_members p where p.user_id = other and p.removed_at is null) then
    return 'not_in_pilot';
  end if;

  -- 3. The caller's own account.
  if not public.member_is_active(me) then return 'not_active_member'; end if;
  if exists (select 1 from public.member_restrictions m where m.user_id = me and m.lifted_at is null and (m.until is null or m.until > now())) then
    return 'moderator_mute';
  end if;

  -- 4. The other person (one answer for every reason, so nothing about their moderation is revealed).
  if not public.member_is_active(other)
     or exists (select 1 from public.member_restrictions m where m.user_id = other and m.lifted_at is null and (m.until is null or m.until > now())) then
    return 'unavailable';
  end if;

  -- 5. Blocking, either way.
  if public.is_blocked_between(me, other) then return 'blocked'; end if;

  -- 6. Both people accepted the chat (not a message request waiting in Requests).
  if (select count(*) from public.conversation_settings s
       where s.conversation_id = c.id and s.user_id in (me, other) and s.accepted_at is not null) < 2 then
    return 'not_accepted';
  end if;

  -- 7. Video, when starting: the starter's monthly minutes and calls started today.
  if p_kind = 'video' and p_starting then
    if public.paid_minutes_used(p_starter) >= public.paid_monthly_minutes(p_starter) then return 'minutes_used_up'; end if;
    if public.paid_starts_today(p_starter) >= public.paid_call_rule(array['daily_starts'], 5) then return 'daily_limit'; end if;
  end if;

  return 'ok';
end $$;
revoke all on function public.call_permission_as(uuid, text, uuid, boolean) from public, anon, authenticated;

create or replace function public.call_permission(p_conversation uuid, p_kind text default 'voice') returns text
language sql stable security definer set search_path = public as $$
  select public.call_permission_as(p_conversation, p_kind, auth.uid(), true);
$$;
revoke all on function public.call_permission(uuid, text) from public, anon;
grant execute on function public.call_permission(uuid, text) to authenticated;

-- Answering: same as 0076, but the paid check is on the person who STARTED the call, and the starter's minutes and
-- daily starts are not checked again (they were checked when the call started).
create or replace function public.answer_call(p_call uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  k public.calls;
  why text;
begin
  select * into k from public.calls where id = p_call for update;
  if me is null or not found or me <> k.callee_id then raise exception 'call_not_yours' using errcode = 'P0001'; end if;
  if k.status <> 'ringing' then return 'ended'; end if;
  if k.started_at < now() - interval '90 seconds' then
    perform public.close_stale_calls(array[me]);
    return 'ended';
  end if;
  why := public.call_permission_as(k.conversation_id, k.kind, k.caller_id, false);
  if why <> 'ok' then
    update public.calls set status = 'ended', ended_at = now(), end_reason = 'failed' where id = p_call;
    update public.call_signals set payload = null where call_id = p_call;
    return why;
  end if;
  update public.calls set status = 'connected', answered_at = now() where id = p_call;
  return 'ok';
end $$;
revoke all on function public.answer_call(uuid) from public, anon;
grant execute on function public.answer_call(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. The member's own allowance, for the screen.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.my_call_allowance() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'paid', t is not null,
    'tier', t,
    'paid_until', (select p.paid_until from public.profiles p where p.id = auth.uid()),
    'max_people', public.paid_call_rule(array['max_people'], 5),
    'call_minutes', case when t is null then 0 else public.paid_call_minutes(auth.uid()) end,
    'monthly_minutes', public.paid_monthly_minutes(auth.uid()),
    'used_minutes', public.paid_minutes_used(auth.uid()),
    'left_minutes', greatest(0, public.paid_monthly_minutes(auth.uid()) - public.paid_minutes_used(auth.uid())),
    'starts_today', public.paid_starts_today(auth.uid()),
    'daily_starts', public.paid_call_rule(array['daily_starts'], 5),
    'camera_starts_off', true,
    'video_on', public.chat_switch_on('video_calls'),
    'group_on', public.chat_switch_on('group_calls')) end
  from (select public.member_paid_tier(auth.uid()) as t) x;
$$;
revoke all on function public.my_call_allowance() from public, anon;
grant execute on function public.my_call_allowance() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 7. The time limit.
-- ---------------------------------------------------------------------------------------------------------------
alter table public.calls drop constraint if exists calls_end_reason_check;
alter table public.calls add constraint calls_end_reason_check check (end_reason in
  ('completed', 'missed', 'declined', 'cancelled', 'busy', 'failed', 'limit_reached', 'time_limit'));

-- Same as 0076, plus: a connected video call past its starter's longest-call limit ends as "time_limit", at the limit.
create or replace function public.close_stale_calls(p_people uuid[]) returns void
language sql security definer set search_path = public as $$
  update public.calls set status = 'ended', ended_at = now(), end_reason = 'missed'
   where status = 'ringing' and started_at < now() - interval '90 seconds'
     and (caller_id = any (p_people) or callee_id = any (p_people));
  update public.calls k set status = 'ended', end_reason = 'time_limit',
         ended_at = k.answered_at + make_interval(mins => public.paid_call_minutes(k.caller_id))
   where k.status = 'connected' and k.kind = 'video'
     and k.answered_at + make_interval(mins => public.paid_call_minutes(k.caller_id)) < now()
     and (k.caller_id = any (p_people) or k.callee_id = any (p_people));
  update public.calls set status = 'ended', ended_at = now(), end_reason = 'failed'
   where status = 'connected' and answered_at < now() - interval '6 hours'
     and (caller_id = any (p_people) or callee_id = any (p_people));
  update public.call_signals s set payload = null
   from public.calls c where c.id = s.call_id and c.status = 'ended' and s.payload is not null
     and (c.caller_id = any (p_people) or c.callee_id = any (p_people));
$$;
revoke all on function public.close_stale_calls(uuid[]) from public, anon, authenticated;

commit;
