-- Undo 0080 (paid video and group call rules). Keeps a copy of the rules row and of every paid end date first, then
-- puts the 0073-0076 versions of the switch and call checks back. Calls, messages and chats are not deleted; calls
-- that ended by the time limit are relabelled "completed" (the reason did not exist before 0080). The Video and Group
-- switches are set back to Off (before 0080 they could only be Off).
begin;
create table if not exists public.backup_0080_undo as select id, tier, paid_until from public.profiles where paid_until is not null;
alter table public.backup_0080_undo enable row level security;
revoke all on public.backup_0080_undo from public, anon, authenticated;
create table if not exists public.backup_0080_undo_rules as select * from public.settings where key = 'paid_call_rules';
alter table public.backup_0080_undo_rules enable row level security;
revoke all on public.backup_0080_undo_rules from public, anon, authenticated;

update public.settings set value = value || jsonb_build_object('video_calls', 'off', 'group_calls', 'off') where key = 'chat_switches';

-- chat_switch_mode: back to 0074.
create or replace function public.chat_switch_mode(p_name text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_name in ('video_calls', 'group_calls') then 'off'
    when v in ('off', 'pilot', 'everyone') then v
    when p_name in ('metrics', 'voice_calls', 'call_relay') then 'off'
    else 'everyone' end
  from (select (select s.value ->> p_name from public.settings s where s.key = 'chat_switches') as v) x;
$$;
revoke all on function public.chat_switch_mode(text) from public;
grant execute on function public.chat_switch_mode(text) to anon, authenticated, service_role;

-- chat_switch_on: back to 0073.
create or replace function public.chat_switch_on(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.chat_switch_mode(p_name)
    when 'everyone' then true
    when 'pilot' then exists (select 1 from public.chat_pilot_members p where p.user_id = auth.uid() and p.removed_at is null)
    else false end;
$$;
revoke all on function public.chat_switch_on(text) from public, anon;
grant execute on function public.chat_switch_on(text) to authenticated, service_role;

-- call_permission: back to 0075.
create or replace function public.call_permission(p_conversation uuid, p_kind text default 'voice') returns text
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

  return 'ok';
end $$;
revoke all on function public.call_permission(uuid, text) from public, anon;
grant execute on function public.call_permission(uuid, text) to authenticated;

-- answer_call: back to 0076.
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
  why := public.call_permission(k.conversation_id, k.kind);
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

-- close_stale_calls: back to 0076.
create or replace function public.close_stale_calls(p_people uuid[]) returns void
language sql security definer set search_path = public as $$
  update public.calls set status = 'ended', ended_at = now(), end_reason = 'missed'
   where status = 'ringing' and started_at < now() - interval '90 seconds'
     and (caller_id = any (p_people) or callee_id = any (p_people));
  update public.calls set status = 'ended', ended_at = now(), end_reason = 'failed'
   where status = 'connected' and answered_at < now() - interval '6 hours'
     and (caller_id = any (p_people) or callee_id = any (p_people));
  update public.call_signals s set payload = null
   from public.calls c where c.id = s.call_id and c.status = 'ended' and s.payload is not null
     and (c.caller_id = any (p_people) or c.callee_id = any (p_people));
$$;
revoke all on function public.close_stale_calls(uuid[]) from public, anon, authenticated;

update public.calls set end_reason = 'completed' where end_reason = 'time_limit';
alter table public.calls drop constraint if exists calls_end_reason_check;
alter table public.calls add constraint calls_end_reason_check check (end_reason in
  ('completed', 'missed', 'declined', 'cancelled', 'busy', 'failed', 'limit_reached'));

drop function if exists public.my_call_allowance();
drop function if exists public.call_permission_as(uuid, text, uuid, boolean);
drop function if exists public.paid_starts_today(uuid);
drop function if exists public.paid_minutes_used(uuid);
drop function if exists public.paid_monthly_minutes(uuid);
drop function if exists public.paid_call_minutes(uuid);
drop function if exists public.member_paid_tier(uuid);
drop trigger if exists protect_paid_until on public.profiles;
drop function if exists public.protect_paid_until();
alter table public.profiles drop column if exists paid_until;
drop function if exists public.paid_call_rule(text[], int);
delete from public.settings where key = 'paid_call_rules';
commit;
