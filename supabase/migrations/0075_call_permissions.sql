-- 0075: Phase 7 Step 4. Who may call whom (FLAME PH Chat calls; owner's plan, 23 Dec 2026).
--
-- Only ADDS one check and makes the 0074 call history check use it. Nothing is deleted or renamed; no chat, message
-- or call row is touched. Nothing changes for members: calls are still switched off and there is no Call button yet.
--
-- call_permission(chat, kind) answers 'ok' or the reason a call is refused, for the signed-in member. It reuses the
-- chat rules that already exist (nothing is copied):
--   calls_off          the call switch is Off (Admin > Chat launch); video is always off for now (locked in 0074)
--   not_in_pilot       the switch is on "Pilot only" and the caller or the other person is not on the pilot list
--   not_in_chat        no such chat, or the caller is not one of its two people (also group chats: calls are one-to-one)
--   not_active_member  the caller's account is suspended or closed (profiles.status, as start_conversation uses)
--   moderator_mute     the caller is muted or banned by a moderator right now (member_restrictions, as messages use)
--   unavailable        the other person is suspended, closed, muted or banned. Said this way on purpose, so a caller
--                      never learns about another member's moderation
--   blocked            either person blocked the other (is_blocked_between, as chat uses)
--   not_accepted       the chat is not accepted by both people yet (a message request still in Requests)
-- The checks run in that order, so when calls are off nothing else about the people is looked at.
--
-- The 0074 call history check now also requires, for any call written for a signed-in member, that the caller is that
-- member and that call_permission() says 'ok'.
--
-- Undo: supabase/rollback/0075_call_permissions_undo.sql. Tests (local copy only): supabase/tests/0075-database-tests.sql.

begin;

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

-- Yes/no version, for the screen.
create or replace function public.can_call(p_conversation uuid, p_kind text default 'voice') returns boolean
language sql stable security definer set search_path = public as $$
  select public.call_permission(p_conversation, p_kind) = 'ok';
$$;
revoke all on function public.can_call(uuid, text) from public, anon;
grant execute on function public.can_call(uuid, text) to authenticated;

-- The 0074 check on every new call row, now with the permission rules for a signed-in member.
create or replace function public.calls_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.conversations; why text;
begin
  select * into c from public.conversations where id = new.conversation_id;
  if not found or least(new.caller_id, new.callee_id) <> least(c.member_a, c.member_b)
     or greatest(new.caller_id, new.callee_id) <> greatest(c.member_a, c.member_b) then
    raise exception 'call_not_in_chat' using errcode = 'P0001';
  end if;
  if auth.uid() is not null then
    if new.caller_id <> auth.uid() then raise exception 'call_not_yours' using errcode = 'P0001'; end if;
    why := public.call_permission(new.conversation_id, new.kind);
    if why = 'calls_off' then raise exception 'feature_paused' using errcode = 'P0001'; end if;
    if why <> 'ok' then raise exception '%', 'call_' || why using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;
revoke all on function public.calls_before_insert() from public, anon, authenticated;

commit;
