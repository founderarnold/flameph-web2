-- Undo 0075: who may call whom. Roll the app back to before the 0075 pull request first.
-- Kept: every chat, message and call history row exactly as they are (0075 never changed any row).
-- Puts the 0074 call history check back exactly as 0074 made it, then removes the two permission checks.
begin;

create or replace function public.calls_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = new.conversation_id;
  if not found or least(new.caller_id, new.callee_id) <> least(c.member_a, c.member_b)
     or greatest(new.caller_id, new.callee_id) <> greatest(c.member_a, c.member_b) then
    raise exception 'call_not_in_chat' using errcode = 'P0001';
  end if;
  if auth.uid() is not null and not public.chat_switch_on(case new.kind when 'video' then 'video_calls' else 'voice_calls' end) then
    raise exception 'feature_paused' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.calls_before_insert() from public, anon, authenticated;

drop function if exists public.can_call(uuid, text);
drop function if exists public.call_permission(uuid, text);

commit;
