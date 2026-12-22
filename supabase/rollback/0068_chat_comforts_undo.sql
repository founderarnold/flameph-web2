-- Undo 0068: everyday chat comforts. Text messages are kept. Removed messages stay removed ("Message removed").
-- Lost: replies (links only), reactions, pin/mute/archive switches, the Requests folder, and chat files
-- (the chat-media bucket is emptied and dropped). Roll the app back to before the 0068 PR first.
begin;
drop function if exists public.search_my_messages(text, int);
drop trigger if exists direct_messages_settings_after on public.direct_messages;
drop function if exists public.direct_messages_settings_after();
drop function if exists public.set_conversation_setting(uuid, text);
drop table if exists public.conversation_settings;
drop function if exists public.react_message(uuid, text);
drop table if exists public.message_reactions;
drop function if exists public.remove_message(uuid);
drop function if exists public.edit_message(uuid, text);

-- The send check exactly as 0021 left it.
create or replace function public.direct_messages_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.conversations; other uuid; verdict text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into c from public.conversations where id = new.conversation_id;
  if c.id is null or me not in (c.member_a, c.member_b) then raise exception 'not_found'; end if;
  other := case when me = c.member_a then c.member_b else c.member_a end;
  if not public.member_is_active(me) then raise exception 'not_active_member'; end if;
  if public.member_is_muted(me) then raise exception 'moderator_mute'; end if;
  if public.is_blocked_between(me, other) then raise exception 'blocked'; end if;
  if not public.member_is_active(other) then raise exception 'not_available'; end if;
  -- Rate limit: 30 messages in 10 minutes and 300 a day, across all conversations.
  if (select count(*) from public.direct_messages m where m.sender_id = me and m.created_at > now() - interval '10 minutes') >= 30
     or (select count(*) from public.direct_messages m where m.sender_id = me and m.created_at > now() - interval '1 day') >= 300 then
    raise exception 'message_rate_limit';
  end if;
  new.body := btrim(new.body);
  verdict := public.moderation_text_check(new.body);
  if verdict = 'block' then raise exception 'blocked_words'; end if;
  new.sender_id := me;
  new.created_at := now();
  new.hidden_at := null;
  return new;
end $$;

drop policy if exists chat_media_upload on storage.objects;
drop policy if exists chat_media_read on storage.objects;
revoke insert (reply_to, attachment_path, attachment_kind, attachment_name, attachment_size, attachment_seconds) on public.direct_messages from authenticated;
drop index if exists public.direct_messages_reply;
drop index if exists public.direct_messages_attachment;
alter table public.direct_messages drop constraint if exists direct_messages_attachment_ok;
alter table public.direct_messages drop column if exists reply_to, drop column if exists edited_at, drop column if exists removed_at,
  drop column if exists attachment_path, drop column if exists attachment_kind, drop column if exists attachment_name,
  drop column if exists attachment_size, drop column if exists attachment_seconds;
-- Supabase keeps the files themselves; delete them in Storage > chat-media first, then the bucket can go.
delete from storage.buckets where id = 'chat-media' and not exists (select 1 from storage.objects where bucket_id = 'chat-media');
commit;
