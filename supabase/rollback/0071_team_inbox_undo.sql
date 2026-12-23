-- Undo 0071: the shared Business inbox. Roll the app back to before the 0071 PR first.
-- Kept: every personal chat, exactly as before, and every quote, request and record (only their chat cards go).
-- Business chats are copied into schema backup_0071_undo (chats, messages, staff notes, staff, branches, quick replies,
-- greeting/hours settings, record cards) and then removed from the app, because the old one-chat-per-pair
-- rule cannot come back while a customer has both a personal chat and a business chat with the same owner.
-- The functions get back their 0021 / 0066 / 0068 definitions, word for word.
begin;

-- A copy from an earlier undo is kept under a new name, never overwritten.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'backup_0071_undo') then
    execute format('alter schema backup_0071_undo rename to %I', 'backup_0071_undo_' || to_char(clock_timestamp(), 'YYYYMMDD_HH24MISS'));
  end if;
end $$;
create schema backup_0071_undo;
revoke all on schema backup_0071_undo from public, anon, authenticated;
create table backup_0071_undo.conversations as select * from public.conversations where customer_id is not null;
create table backup_0071_undo.direct_messages as select m.* from public.direct_messages m join public.conversations c on c.id = m.conversation_id where c.customer_id is not null;
create table backup_0071_undo.business_chat_notes as select * from public.business_chat_notes;
create table backup_0071_undo.business_team_members as select * from public.business_team_members;
create table backup_0071_undo.business_saved_replies as select * from public.business_saved_replies;
create table backup_0071_undo.business_branches as select * from public.business_branches;
create table backup_0071_undo.business_inbox_settings as select * from public.business_inbox_settings;
create table backup_0071_undo.chat_record_cards as select * from public.chat_record_cards;

-- Live channels and the team's read rule.
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists flameph_team_listen on realtime.messages';
    execute 'drop policy if exists flameph_team_send on realtime.messages';
  end if;
end $$;
drop policy if exists conversations_team on public.conversations;

-- Business chats leave the app (copies above). Their messages, reactions, settings and notes go with them.
delete from public.conversations where customer_id is not null;

-- Quote and record cards: the triggers on the real records go first, so quotes and records keep working.
drop trigger if exists chat_card_from_quote on public.service_quotes;
drop trigger if exists chat_card_from_record on public.transaction_records;
drop function if exists public.chat_card_from_quote();
drop function if exists public.chat_card_from_record();
drop table if exists public.chat_record_cards;
drop function if exists public.business_chat_between(uuid, uuid);

drop function if exists public.can_use_team_channel(text);
drop function if exists public.business_inbox_report(uuid, int);
drop function if exists public.my_team_inboxes();
drop function if exists public.save_business_branch(uuid, uuid, text);
drop function if exists public.set_business_team_branch(uuid, uuid, uuid);
drop function if exists public.set_business_team_role(uuid, uuid, text);
drop function if exists public.remove_business_team_member(uuid, uuid);
drop function if exists public.answer_business_team_invite(uuid, boolean);
drop function if exists public.invite_business_team_member(uuid, uuid, text, uuid);
drop function if exists public.delete_business_reply(uuid);
drop function if exists public.save_business_reply(uuid, uuid, text, text, text);
drop function if exists public.set_business_chat_follow_up(uuid, timestamptz, text);
drop function if exists public.set_business_chat_label(uuid, text);
drop function if exists public.route_business_chat(uuid, uuid);
drop function if exists public.assign_business_chat(uuid, uuid);
drop function if exists public.save_business_inbox_settings(uuid, boolean, text, boolean, text, jsonb);
drop function if exists public.business_open_now(jsonb, timestamptz);
drop function if exists public.add_business_note(uuid, text);
drop function if exists public.open_business_chat_for_lead(uuid);
drop function if exists public.start_business_chat(uuid);

-- 0021: is_conversation_member
create or replace function public.is_conversation_member(conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.conversations c where c.id = conv and auth.uid() in (c.member_a, c.member_b));
$$;
revoke all on function public.is_conversation_member(uuid) from public;
grant execute on function public.is_conversation_member(uuid) to authenticated;

-- 0066 (+ 0067: no visitors): can_use_conversation_channel
create or replace function public.can_use_conversation_channel(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and p_topic ~ '^conversation:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and exists (select 1 from public.conversations c
                  where c.id = substring(p_topic from 14)::uuid and auth.uid() in (c.member_a, c.member_b))
     and not exists (select 1 from public.conversations c
                  where c.id = substring(p_topic from 14)::uuid and public.is_blocked_between(c.member_a, c.member_b));
$$;
revoke all on function public.can_use_conversation_channel(text) from public;
grant execute on function public.can_use_conversation_channel(text) to authenticated;
revoke execute on function public.can_use_conversation_channel(text) from anon;

-- 0021: start_conversation
create or replace function public.start_conversation(p_other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); a uuid; b uuid; cid uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_other is null or p_other = me then raise exception 'not_found'; end if;
  a := least(me, p_other); b := greatest(me, p_other);
  select id into cid from public.conversations where member_a = a and member_b = b;
  if cid is not null then return cid; end if;
  if not public.member_is_active(me) then raise exception 'not_active_member'; end if;
  if public.member_is_muted(me) then raise exception 'moderator_mute'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_other and p.status = 'active') then raise exception 'not_found'; end if;
  if public.is_blocked_between(me, p_other) then raise exception 'blocked'; end if;
  -- New conversations: at most 20 a day per member (stops cold-message spam; replies are not limited by this).
  if (select count(*) from public.conversations c where c.started_by = me and c.created_at > now() - interval '1 day') >= 20 then
    raise exception 'new_conversation_limit';
  end if;
  insert into public.conversations (member_a, member_b, started_by) values (a, b, me)
    on conflict (member_a, member_b) do nothing returning id into cid;
  if cid is null then select id into cid from public.conversations where member_a = a and member_b = b; end if;
  return cid;
end $$;
revoke all on function public.start_conversation(uuid) from public;
grant execute on function public.start_conversation(uuid) to authenticated;

-- 0021: mark_conversation_read
create or replace function public.mark_conversation_read(p_conversation uuid) returns void
language sql security definer set search_path = public as $$
  update public.conversations set
    a_read_at = case when member_a = auth.uid() then now() else a_read_at end,
    b_read_at = case when member_b = auth.uid() then now() else b_read_at end
  where id = p_conversation and auth.uid() in (member_a, member_b);
$$;
revoke all on function public.mark_conversation_read(uuid) from public;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- 0021: direct_messages_after
create or replace function public.direct_messages_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.conversations set
    last_message_at = new.created_at, last_sender_id = new.sender_id, last_preview = left(new.body, 140),
    a_read_at = case when member_a = new.sender_id then new.created_at else a_read_at end,
    b_read_at = case when member_b = new.sender_id then new.created_at else b_read_at end
  where id = new.conversation_id;
  return null;
end $$;

-- 0068: direct_messages_prepare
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

drop function if exists public.business_role_of(uuid, uuid);
drop table if exists public.business_inbox_settings;
drop table if exists public.business_saved_replies;
drop table if exists public.business_chat_notes;
drop table if exists public.business_team_members;
drop function if exists public.is_business_chat_staff(uuid);

-- Automatic greeting/away messages only ever lived in business chats, which are gone now.
alter table public.direct_messages drop constraint if exists direct_messages_auto_kind_check;
alter table public.direct_messages drop column if exists auto_kind;

-- The conversations table as it was.
drop index if exists public.conversations_business;
drop index if exists public.conversations_business_customer;
alter table public.conversations add constraint conversations_pair unique (member_a, member_b);
drop index if exists public.conversations_pair_personal;
alter table public.conversations drop constraint if exists conversations_customer_in_pair;
alter table public.conversations drop constraint if exists conversations_label_check;
alter table public.conversations drop constraint if exists conversations_follow_up_note_check;
alter table public.conversations
  drop column if exists follow_up_by, drop column if exists follow_up_note, drop column if exists follow_up_at,
  drop column if exists label_at, drop column if exists label, drop column if exists assigned_at,
  drop column if exists assigned_to, drop column if exists branch_id, drop column if exists customer_id,
  drop column if exists business_id;
drop table if exists public.business_branches;
drop function if exists public.can_see_business_chat(uuid, uuid, uuid);
drop function if exists public.business_team_role(uuid);

commit;

-- Checks after the undo:
--   select count(*) from pg_constraint where conname = 'conversations_pair';                                 -- 1
--   select to_regclass('public.business_chat_notes'), to_regclass('public.chat_record_cards');                -- null, null
--   select count(*) from pg_trigger where tgname like 'chat_card_from_%';                                    -- 0
--   select count(*) from information_schema.columns where table_name = 'conversations' and column_name = 'business_id'; -- 0
