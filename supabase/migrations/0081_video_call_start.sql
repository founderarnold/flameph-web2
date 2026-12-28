-- 0081: Phase 7 Step 15, piece 2b. Start a one-to-one VIDEO call (owner's tier rules, 28 Dec 2026).
--
-- Only ADDS one function. Nothing is deleted or renamed; no chat, message or call row is touched. Nothing changes for
-- members: the Video calls switch stays OFF (its saved value is not touched), so nobody can start a video call yet.
--
--   start_video_call(chat): the same steps as start_call (0076) for a call of kind 'video'. The 0080 rules run first
--   (call_permission(chat, 'video')): the switch, the pilot list, the person starting must be PAID, their monthly
--   minutes and their 5 starts a day. The 0075 check on every new call row runs the same rules again.
--   One-to-one video goes phone to phone (with the call helper only when needed), like voice calls. Group calls of
--   3 to 5 people go through the rented video service (Cloudflare Realtime) in the next piece.
--
-- The camera always starts off: that is done on the phone (the call starts with the microphone only).
-- Undo: supabase/rollback/0081_video_call_start_undo.sql. Tests (local copy only): supabase/tests/0081-database-tests.sql.

begin;

create or replace function public.start_video_call(p_conversation uuid) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  other uuid;
  why text;
  new_id uuid;
begin
  if me is null then raise exception 'call_not_signed_in' using errcode = 'P0001'; end if;
  why := public.call_permission(p_conversation, 'video');
  if why = 'calls_off' then raise exception 'feature_paused' using errcode = 'P0001'; end if;
  if why <> 'ok' then raise exception '%', 'call_' || why using errcode = 'P0001'; end if;
  select * into c from public.conversations where id = p_conversation;
  other := case when me = c.member_a then c.member_b else c.member_a end;

  -- The same limit as voice calls: no more than 20 call attempts in 10 minutes from one person.
  if (select count(*) from public.calls where caller_id = me and started_at > now() - interval '10 minutes') >= 20 then
    raise exception 'call_too_many' using errcode = 'P0001';
  end if;

  perform public.close_stale_calls(array[me, other]);
  if exists (select 1 from public.calls where status <> 'ended' and me in (caller_id, callee_id)) then
    raise exception 'call_you_are_on_a_call' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.calls where status <> 'ended' and other in (caller_id, callee_id)) then
    insert into public.calls (conversation_id, caller_id, callee_id, kind, status, ended_at, end_reason)
    values (p_conversation, me, other, 'video', 'ended', now(), 'busy') returning id into new_id;
    return new_id;
  end if;

  insert into public.calls (conversation_id, caller_id, callee_id, kind, status, route)
  values (p_conversation, me, other, 'video', 'ringing', 'direct') returning id into new_id;
  return new_id;
end $$;
revoke all on function public.start_video_call(uuid) from public, anon;
grant execute on function public.start_video_call(uuid) to authenticated;

commit;
