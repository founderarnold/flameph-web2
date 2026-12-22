-- 0068: Everyday chat comforts (FLAME PH Chat, Phase 3; owner: "ready for next phase?" 22 Dec 2026).
--
-- Done when: a member can send a product photo and a voice note, reply to one message, and find an old price by
-- searching. Also: reactions, edit (15 minutes), remove, pin, mute, archive, and a Requests folder for strangers.
--
-- Additive only. New columns are empty on every existing message; nothing is deleted or renamed.
--   1. chat-media: a PRIVATE storage bucket (10 MB a file; photos, PDFs and voice notes only). A file can be read only
--      by the two members of the chat, and only while a message that shows it is not removed or hidden.
--   2. direct_messages: reply_to, edited_at, removed_at and one attachment (path, kind, name, size, seconds). The send
--      check (direct_messages_prepare) now also checks the reply and the attachment. The text stays required: a photo
--      without a caption is sent as "📷 Photo" so previews, alerts, reports and search keep working.
--   3. edit_message (sender, 15 minutes) and remove_message (sender; not while a report on it is open).
--   4. message_reactions: one reaction per member per message, from a short list.
--   5. conversation_settings: per member pin, mute and archive, and accepted_at for the Requests folder. Every member
--      of every existing chat is marked accepted, so no old chat moves to Requests. Sending a message accepts the chat.
--   6. search_my_messages(q): finds words, names or prices in the member's own chats.
--
-- Undo: supabase/rollback/0068_chat_comforts_undo.sql. Tests (local copy only): supabase/tests/0068-database-tests.sql.

begin;

-- 1. Private bucket for chat files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf',
              'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac'])
on conflict (id) do nothing;

-- 2. Message columns.
alter table public.direct_messages add column if not exists reply_to uuid references public.direct_messages(id) on delete set null;
alter table public.direct_messages add column if not exists edited_at timestamptz;
alter table public.direct_messages add column if not exists removed_at timestamptz;
alter table public.direct_messages add column if not exists attachment_path text;
alter table public.direct_messages add column if not exists attachment_kind text;
alter table public.direct_messages add column if not exists attachment_name text;
alter table public.direct_messages add column if not exists attachment_size int;
alter table public.direct_messages add column if not exists attachment_seconds int;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'direct_messages_attachment_ok') then
    alter table public.direct_messages add constraint direct_messages_attachment_ok check (
      (attachment_path is null and attachment_kind is null and attachment_name is null and attachment_size is null and attachment_seconds is null)
      or (attachment_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|heic|pdf|webm|ogg|m4a|mp3|aac)$'
          and attachment_kind in ('image', 'pdf', 'voice')
          and (attachment_name is null or char_length(attachment_name) between 1 and 120)
          and (attachment_size is null or attachment_size between 1 and 10485760)
          and (attachment_seconds is null or attachment_seconds between 0 and 300)));
  end if;
end $$;
create index if not exists direct_messages_reply on public.direct_messages (reply_to) where reply_to is not null;
create index if not exists direct_messages_attachment on public.direct_messages (attachment_path) where attachment_path is not null;
grant insert (conversation_id, body, client_id, reply_to, attachment_path, attachment_kind, attachment_name, attachment_size, attachment_seconds)
  on public.direct_messages to authenticated;

-- Files: upload into your own folder of a chat you are in; read while a message shows the file (or it is your own,
-- just uploaded and not sent yet). Path: <conversation id>/<your id>/<random id>.<ext>
drop policy if exists chat_media_upload on storage.objects;
create policy chat_media_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media'
              and (storage.foldername(name))[2] = auth.uid()::text
              and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
              and public.is_conversation_member(((storage.foldername(name))[1])::uuid));
drop policy if exists chat_media_read on storage.objects;
create policy chat_media_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and (
    (owner_id = auth.uid()::text and not exists (select 1 from public.direct_messages m where m.attachment_path = storage.objects.name and m.removed_at is not null))
    or exists (select 1 from public.direct_messages m
               where m.attachment_path = storage.objects.name and m.removed_at is null and m.hidden_at is null
                 and public.is_conversation_member(m.conversation_id))));

-- The send check, now with replies and attachments. Everything from 0021 is kept as it was.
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
  -- A reply must point at a message in the same chat.
  if new.reply_to is not null and not exists (select 1 from public.direct_messages r where r.id = new.reply_to and r.conversation_id = new.conversation_id) then
    raise exception 'not_found';
  end if;
  -- A file must be the sender's own upload, in this chat's folder, and actually stored.
  if new.attachment_path is not null then
    if split_part(new.attachment_path, '/', 1) <> new.conversation_id::text or split_part(new.attachment_path, '/', 2) <> me::text
       or not exists (select 1 from storage.objects o where o.bucket_id = 'chat-media' and o.name = new.attachment_path and o.owner_id = me::text) then
      raise exception 'attachment_missing';
    end if;
    if exists (select 1 from public.direct_messages m where m.attachment_path = new.attachment_path) then raise exception 'attachment_missing'; end if;
    -- Shown size comes from storage, not from the phone.
    select (o.metadata ->> 'size')::int into new.attachment_size from storage.objects o where o.bucket_id = 'chat-media' and o.name = new.attachment_path;
  end if;
  new.sender_id := me;
  new.created_at := now();
  new.hidden_at := null;
  new.edited_at := null;
  new.removed_at := null;
  return new;
end $$;

-- 3. Edit (15 minutes) and remove.
create or replace function public.edit_message(p_message uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m public.direct_messages; b text := btrim(coalesce(p_body, ''));
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into m from public.direct_messages where id = p_message;
  if m.id is null or m.sender_id <> me then raise exception 'not_found'; end if;
  if m.removed_at is not null or m.hidden_at is not null then raise exception 'not_found'; end if;
  if m.created_at < now() - interval '15 minutes' then raise exception 'edit_too_late'; end if;
  if char_length(b) not between 1 and 2000 then raise exception 'empty'; end if;
  if public.moderation_text_check(b) = 'block' then raise exception 'blocked_words'; end if;
  update public.direct_messages set body = b, edited_at = now() where id = p_message;
  update public.conversations set last_preview = left(b, 140)
   where id = m.conversation_id and last_message_at = m.created_at and last_sender_id = me;
end $$;
revoke all on function public.edit_message(uuid, text) from public, anon;
grant execute on function public.edit_message(uuid, text) to authenticated;

create or replace function public.remove_message(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m public.direct_messages;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into m from public.direct_messages where id = p_message;
  if m.id is null or m.sender_id <> me then raise exception 'not_found'; end if;
  if m.removed_at is not null then return; end if;
  -- Kept while a moderator is looking at a report about it.
  if exists (select 1 from public.moderation_reports r where r.target_type = 'message' and r.target_id = m.id and r.status = 'open') then
    raise exception 'under_review';
  end if;
  update public.direct_messages set body = 'Message removed', removed_at = now(), edited_at = null where id = p_message;
  delete from public.message_reactions where message_id = p_message;
  update public.conversations set last_preview = 'Message removed'
   where id = m.conversation_id and last_message_at = m.created_at and last_sender_id = me;
end $$;
revoke all on function public.remove_message(uuid) from public, anon;
grant execute on function public.remove_message(uuid) to authenticated;

-- 4. Reactions.
create table if not exists public.message_reactions (
  message_id uuid not null references public.direct_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏', '🔥')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists message_reactions_conv on public.message_reactions (conversation_id);
alter table public.message_reactions enable row level security;
revoke all on public.message_reactions from anon, authenticated;
grant select on public.message_reactions to authenticated;
drop policy if exists message_reactions_read on public.message_reactions;
create policy message_reactions_read on public.message_reactions for select to authenticated
  using (public.is_conversation_member(conversation_id));

-- Set, change or (with null) take back your reaction.
create or replace function public.react_message(p_message uuid, p_emoji text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m public.direct_messages; c public.conversations;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into m from public.direct_messages where id = p_message;
  if m.id is null or not public.is_conversation_member(m.conversation_id) then raise exception 'not_found'; end if;
  if p_emoji is null then delete from public.message_reactions where message_id = p_message and user_id = me; return; end if;
  if m.removed_at is not null or m.hidden_at is not null then raise exception 'not_found'; end if;
  select * into c from public.conversations where id = m.conversation_id;
  if public.is_blocked_between(c.member_a, c.member_b) then raise exception 'blocked'; end if;
  insert into public.message_reactions (message_id, user_id, conversation_id, emoji) values (p_message, me, m.conversation_id, p_emoji)
    on conflict (message_id, user_id) do update set emoji = excluded.emoji, created_at = now();
end $$;
revoke all on function public.react_message(uuid, text) from public, anon;
grant execute on function public.react_message(uuid, text) to authenticated;

-- 5. Pin, mute, archive, Requests.
create table if not exists public.conversation_settings (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  pinned_at timestamptz,
  muted boolean not null default false,
  archived_at timestamptz,
  accepted_at timestamptz,
  primary key (conversation_id, user_id)
);
alter table public.conversation_settings enable row level security;
revoke all on public.conversation_settings from anon, authenticated;
grant select on public.conversation_settings to authenticated;
drop policy if exists conversation_settings_own on public.conversation_settings;
create policy conversation_settings_own on public.conversation_settings for select to authenticated using (user_id = auth.uid());

-- One call for every switch. p_what: pin, unpin, mute, unmute, archive, unarchive, accept.
create or replace function public.set_conversation_setting(p_conversation uuid, p_what text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.is_conversation_member(p_conversation) then raise exception 'not_found'; end if;
  if p_what not in ('pin', 'unpin', 'mute', 'unmute', 'archive', 'unarchive', 'accept') then raise exception 'not_found'; end if;
  insert into public.conversation_settings (conversation_id, user_id) values (p_conversation, me) on conflict do nothing;
  update public.conversation_settings set
    pinned_at = case p_what when 'pin' then now() when 'unpin' then null else pinned_at end,
    muted = case p_what when 'mute' then true when 'unmute' then false else muted end,
    archived_at = case p_what when 'archive' then now() when 'unarchive' then null else archived_at end,
    accepted_at = case when p_what = 'accept' then coalesce(accepted_at, now()) else accepted_at end
  where conversation_id = p_conversation and user_id = me;
end $$;
revoke all on function public.set_conversation_setting(uuid, text) from public, anon;
grant execute on function public.set_conversation_setting(uuid, text) to authenticated;

-- Sending accepts the chat for the sender, and a new message takes the chat out of the archive for both.
create or replace function public.direct_messages_settings_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.conversation_settings (conversation_id, user_id, accepted_at) values (new.conversation_id, new.sender_id, now())
    on conflict (conversation_id, user_id) do update set accepted_at = coalesce(public.conversation_settings.accepted_at, now());
  update public.conversation_settings set archived_at = null where conversation_id = new.conversation_id and archived_at is not null;
  return null;
end $$;
drop trigger if exists direct_messages_settings_after on public.direct_messages;
create trigger direct_messages_settings_after after insert on public.direct_messages for each row execute function public.direct_messages_settings_after();

-- Every existing chat counts as accepted by both members (nothing moves to Requests).
insert into public.conversation_settings (conversation_id, user_id, accepted_at)
select c.id, u.uid, now() from public.conversations c cross join lateral (values (c.member_a), (c.member_b)) as u(uid)
on conflict (conversation_id, user_id) do nothing;

-- 6. Search the member's own chats. Removed and hidden messages are not searched.
create or replace function public.search_my_messages(p_q text, p_limit int default 30)
returns table (message_id uuid, conversation_id uuid, sender_id uuid, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); q text := btrim(coalesce(p_q, ''));
begin
  if me is null or char_length(q) < 2 then return; end if;
  q := left(q, 80);
  return query
    select m.id, m.conversation_id, m.sender_id, left(m.body, 300), m.created_at
    from public.conversations c
    join public.direct_messages m on m.conversation_id = c.id
    where me in (c.member_a, c.member_b)
      and m.removed_at is null and m.hidden_at is null
      and m.body ilike '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
    order by m.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 50);
end $$;
revoke all on function public.search_my_messages(text, int) from public, anon;
grant execute on function public.search_my_messages(text, int) to authenticated;

-- Reactions are NOT added to Realtime: a removed reaction would be sent to every listener (Realtime does not apply row
-- level security to deletes). The two members tell each other over their private chat channel instead (0066), and
-- the phone reads the reactions again.

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select public from storage.buckets where id = 'chat-media';                                                     -- false
--   b. select count(*) from pg_policies where schemaname = 'storage' and policyname like 'chat_media_%';               -- 2
--   c. select count(*) from information_schema.columns where table_name = 'direct_messages' and column_name in
--        ('reply_to','edited_at','removed_at','attachment_path','attachment_kind','attachment_name','attachment_size','attachment_seconds'); -- 8
--   d. select relrowsecurity from pg_class where oid = 'public.message_reactions'::regclass;                           -- true
--   e. select relrowsecurity from pg_class where oid = 'public.conversation_settings'::regclass;                       -- true
--   f. select has_function_privilege('anon', 'public.search_my_messages(text, int)', 'execute');                       -- false
--   g. select count(*) from public.conversations c where not exists (select 1 from public.conversation_settings s
--        where s.conversation_id = c.id and s.user_id = c.member_a and s.accepted_at is not null);                     -- 0
