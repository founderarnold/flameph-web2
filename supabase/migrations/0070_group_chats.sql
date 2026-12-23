-- 0070: Group chats and announcement channels (FLAME PH Chat, Phase 4; owner's brief, 22 Dec 2026).
--
-- Reuses the existing groups (community_groups, group_members from 0018) and chapters. Nothing is deleted or renamed,
-- and no existing row is changed except that existing group members are marked as plain members (the new defaults).
--
--   1. community_groups gets two more kinds:
--        'chat'     a group chat a member makes (up to 256 people). Open or private. Invite link that admins can turn
--                   off or change. Private groups: admins approve each new member.
--        'channel'  an announcement channel: FLAME PH HQ (every active member reads it) or a chapter's (members of that
--                   chapter read it). Only admins post; members read and react.
--      The existing chapter groups also get a group chat (members of the chapter group talk there).
--   2. group_members gets role (owner / admin / member), status (active / pending approval), notify (all / mentions
--      only / off) and last_read_at. Who is in a private group chat is visible only to its members.
--   3. group_messages, group_message_reactions and group_bans (removed and blocked from coming back).
--   4. Every change goes through the functions below, which check the rules in the database:
--      leaving, removing and blocking take effect at once (row level security stops new messages, including on an
--      open screen, because Realtime checks the same rules for every message).
--   5. @mentions: the sender picks members; each one gets an alert unless they turned the group off or blocked the
--      sender. "Mentions only" keeps everything else quiet.
--   6. Reports on group messages: chapter groups and chapter channels go to that chapter's existing queue. A member's
--      own group chat is not in any chapter, so its reports go to the FLAME PH admins only. Being a chapter officer
--      never opens members' private chats; it only lets the officer moderate the chapter's own group and channel.
--
-- Undo: supabase/rollback/0070_group_chats_undo.sql. Tests (local copy only): supabase/tests/0070-database-tests.sql.

begin;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Groups: two more kinds, and the settings a group chat needs.
-- ---------------------------------------------------------------------------------------------------------------
alter table public.community_groups drop constraint if exists community_groups_kind_check;
alter table public.community_groups add constraint community_groups_kind_check
  check (kind in ('industry', 'chapter', 'chat', 'channel'));

alter table public.community_groups
  add column if not exists privacy text not null default 'open',
  add column if not exists invite_code text,
  add column if not exists invite_on boolean not null default true,
  add column if not exists channel_chapter uuid references public.chapters(id) on delete cascade,
  add column if not exists about text,
  add column if not exists last_message_at timestamptz;
alter table public.community_groups drop constraint if exists community_groups_privacy_check;
alter table public.community_groups add constraint community_groups_privacy_check check (privacy in ('open', 'private'));
alter table public.community_groups drop constraint if exists community_groups_invite_code_check;
alter table public.community_groups add constraint community_groups_invite_code_check
  check (invite_code is null or invite_code ~ '^[A-Za-z0-9_-]{16,40}$');
alter table public.community_groups drop constraint if exists community_groups_about_check;
alter table public.community_groups add constraint community_groups_about_check check (about is null or char_length(about) <= 300);
alter table public.community_groups drop constraint if exists community_groups_channel_check;
alter table public.community_groups add constraint community_groups_channel_check
  check (channel_chapter is null or kind = 'channel');
create unique index if not exists community_groups_invite on public.community_groups (invite_code) where invite_code is not null;
-- One HQ channel, and one channel per chapter.
create unique index if not exists community_groups_hq_channel on public.community_groups ((true)) where kind = 'channel' and channel_chapter is null;
create unique index if not exists community_groups_chapter_channel on public.community_groups (channel_chapter) where channel_chapter is not null;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Members: role, approval, alerts, read position.
-- ---------------------------------------------------------------------------------------------------------------
alter table public.group_members
  add column if not exists role text not null default 'member',
  add column if not exists status text not null default 'active',
  add column if not exists notify text not null default 'all',
  add column if not exists last_read_at timestamptz;
alter table public.group_members drop constraint if exists group_members_role_check;
alter table public.group_members add constraint group_members_role_check check (role in ('owner', 'admin', 'member'));
alter table public.group_members drop constraint if exists group_members_status_check;
alter table public.group_members add constraint group_members_status_check check (status in ('active', 'pending'));
alter table public.group_members drop constraint if exists group_members_notify_check;
alter table public.group_members add constraint group_members_notify_check check (notify in ('all', 'mentions', 'off'));
create index if not exists group_members_group_active on public.group_members (group_id) where status = 'active';

create table if not exists public.group_bans (
  group_id uuid not null references public.community_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  banned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.group_bans enable row level security;
revoke all on public.group_bans from anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Who may do what. All security definer, all about the signed-in member only.
-- ---------------------------------------------------------------------------------------------------------------

-- The signed-in member's role in a group: 'owner', 'admin', 'member', or null (not an active member).
-- A chapter's leader is an admin of that chapter's group and channel; FLAME PH admins are admins of the HQ channel.
-- Neither gives any role in a member's own group chat.
create or replace function public.my_group_role(p_group uuid) returns text
language sql stable security definer set search_path = public as $$
  with g as (select * from public.community_groups where id = p_group),
  m as (select gm.role from public.group_members gm where gm.group_id = p_group and gm.user_id = auth.uid() and gm.status = 'active')
  select case
    when auth.uid() is null or not public.member_is_active(auth.uid()) then null
    when exists (select 1 from public.group_bans b where b.group_id = p_group and b.user_id = auth.uid()) then null
    when (select kind from g) = 'channel' and (select channel_chapter from g) is null then
      case when public.is_admin() then 'admin' else 'member' end
    when (select kind from g) = 'channel' then
      case when public.is_admin() or exists (select 1 from public.roles r where r.user_id = auth.uid() and r.role = 'chapter_leader' and r.chapter_id = (select channel_chapter from g)) then 'admin'
           when exists (select 1 from public.profiles p where p.id = auth.uid() and p.chapter_id = (select channel_chapter from g)) then 'member'
           when exists (select 1 from public.community_groups cg join public.group_members gm on gm.group_id = cg.id
                        where cg.kind = 'chapter' and cg.chapter_id = (select channel_chapter from g) and gm.user_id = auth.uid() and gm.status = 'active') then 'member'
      end
    when (select kind from g) = 'chapter' and exists (select 1 from public.roles r where r.user_id = auth.uid() and r.role = 'chapter_leader' and r.chapter_id = (select chapter_id from g))
      then 'admin'
    -- Members whose profile names this chapter are in its group chat too, without having to join first.
    when (select kind from g) = 'chapter' and (select role from m) is null
         and exists (select 1 from public.profiles p where p.id = auth.uid() and p.chapter_id = (select chapter_id from g))
         and not exists (select 1 from public.group_members gm where gm.group_id = p_group and gm.user_id = auth.uid())
      then 'member'
    else (select role from m)
  end;
$$;
revoke all on function public.my_group_role(uuid) from public, anon;
grant execute on function public.my_group_role(uuid) to authenticated;

-- May the signed-in member read this group's chat? (industry groups have no chat: their posts stay in the feed.)
create or replace function public.can_read_group_chat(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.community_groups g where g.id = p_group and g.kind in ('chat', 'channel', 'chapter'))
     and public.my_group_role(p_group) is not null;
$$;
revoke all on function public.can_read_group_chat(uuid) from public, anon;
grant execute on function public.can_read_group_chat(uuid) to authenticated;

-- Group lists: industry and chapter groups and channels stay visible to every member (as before); a member's own
-- group chat only to its members and to people who were sent its invite (through group_by_invite below).
drop policy if exists community_groups_read on public.community_groups;
create policy community_groups_read on public.community_groups for select to authenticated
  using (kind <> 'chat' or exists (select 1 from public.group_members gm where gm.group_id = community_groups.id and gm.user_id = auth.uid()));
-- The invite code is for admins only.
revoke select on public.community_groups from authenticated;
grant select (id, slug, kind, name, sector, chapter_id, priority, created_by, created_at, privacy, invite_on, channel_chapter, about, last_message_at)
  on public.community_groups to authenticated;

-- Members: as before for industry and chapter groups; in a group chat, only its active members see who is in it
-- (and each member always sees their own row, including a pending request).
create or replace function public.can_see_group_members(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.community_groups g where g.id = p_group and g.kind in ('industry', 'chapter'))
      or exists (select 1 from public.group_members gm where gm.group_id = p_group and gm.user_id = auth.uid() and gm.status = 'active');
$$;
revoke all on function public.can_see_group_members(uuid) from public, anon;
grant execute on function public.can_see_group_members(uuid) to authenticated;

drop policy if exists group_members_read on public.group_members;
create policy group_members_read on public.group_members for select to authenticated
  using (user_id = auth.uid() or public.can_see_group_members(group_id));
-- Joining by a plain insert stays for industry and chapter groups only; group chats use the invite functions.
drop policy if exists group_members_join on public.group_members;
create policy group_members_join on public.group_members for insert to authenticated
  with check (user_id = auth.uid() and public.member_is_active(auth.uid())
    and exists (select 1 from public.community_groups g where g.id = group_id and g.kind in ('industry', 'chapter'))
    and not exists (select 1 from public.group_bans b where b.group_id = group_members.group_id and b.user_id = auth.uid()));
-- A plain insert can only make a plain, active member (no self-made owners or admins).
revoke insert on public.group_members from authenticated;
grant insert (group_id, user_id) on public.group_members to authenticated;
-- Leaving with a plain delete stays allowed, except for a group chat's owner (who must hand over first: leave_group_chat).
drop policy if exists group_members_leave on public.group_members;
create policy group_members_leave on public.group_members for delete to authenticated
  using (user_id = auth.uid() and role <> 'owner');

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Messages and reactions.
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.community_groups(id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  client_id uuid,
  reply_to uuid references public.group_messages(id) on delete set null,
  mentions uuid[] not null default '{}' check (cardinality(mentions) <= 20),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  removed_at timestamptz,                       -- the sender removed it
  hidden_at timestamptz,                        -- a group admin or a moderator hid it
  hidden_by uuid references auth.users(id) on delete set null
);
create index if not exists group_messages_group on public.group_messages (group_id, created_at desc);
create index if not exists group_messages_sender on public.group_messages (sender_id, created_at desc);
create unique index if not exists group_messages_client on public.group_messages (sender_id, client_id) where client_id is not null;
create index if not exists group_messages_mentions on public.group_messages using gin (mentions);

alter table public.group_messages enable row level security;
revoke all on public.group_messages from anon, authenticated;
grant select on public.group_messages to authenticated;
grant insert (group_id, body, client_id, reply_to, mentions) on public.group_messages to authenticated;
drop policy if exists group_messages_read on public.group_messages;
-- Only people who may read the group, and never messages from someone either side has blocked.
create policy group_messages_read on public.group_messages for select to authenticated
  using (public.can_read_group_chat(group_id) and (sender_id = auth.uid() or not public.is_blocked_between(auth.uid(), sender_id)));
drop policy if exists group_messages_send on public.group_messages;
create policy group_messages_send on public.group_messages for insert to authenticated
  with check (sender_id = auth.uid() and public.can_read_group_chat(group_id));

-- Every rule for sending, in one place.
create or replace function public.group_messages_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g public.community_groups; my_role text; verdict text; q public.group_messages;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into g from public.community_groups where id = new.group_id;
  if g.id is null or g.kind not in ('chat', 'channel', 'chapter') then raise exception 'not_found'; end if;
  my_role := public.my_group_role(g.id);
  if my_role is null then raise exception 'not_found'; end if;
  if g.kind = 'channel' and my_role not in ('owner', 'admin') then raise exception 'admins_only'; end if;
  if public.member_is_muted(me) then raise exception 'moderator_mute'; end if;
  if (select count(*) from public.group_messages m where m.sender_id = me and m.created_at > now() - interval '10 minutes') >= 30
     or (select count(*) from public.group_messages m where m.sender_id = me and m.created_at > now() - interval '1 day') >= 300 then
    raise exception 'message_rate_limit';
  end if;
  new.body := btrim(new.body);
  verdict := public.moderation_text_check(new.body);
  if verdict = 'block' then raise exception 'blocked_words'; end if;
  if new.reply_to is not null then
    select * into q from public.group_messages where id = new.reply_to;
    if q.id is null or q.group_id <> new.group_id then raise exception 'reply_not_found'; end if;
  end if;
  -- Mentions: only active members of a group chat or chapter group, never yourself, never in a channel
  -- (an announcement already reaches everyone). Unknown ids are dropped quietly.
  if g.kind = 'channel' then
    new.mentions := '{}';
  else
    new.mentions := coalesce((select array_agg(distinct u) from unnest(coalesce(new.mentions, '{}')) u
      where u <> me and exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = u and gm.status = 'active')), '{}');
  end if;
  new.sender_id := me;
  new.created_at := clock_timestamp();   -- the exact moment, so messages sent together keep their order
  new.edited_at := null; new.removed_at := null; new.hidden_at := null; new.hidden_by := null;
  return new;
end $$;
drop trigger if exists group_messages_prepare on public.group_messages;
create trigger group_messages_prepare before insert on public.group_messages for each row execute function public.group_messages_prepare();

-- After a message: the group's last activity, the sender has read up to now, and an alert for each mention.
create or replace function public.group_messages_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare gname text; who text;
begin
  update public.community_groups set last_message_at = new.created_at where id = new.group_id returning name into gname;
  update public.group_members set last_read_at = new.created_at where group_id = new.group_id and user_id = new.sender_id;
  if cardinality(new.mentions) > 0 then
    select coalesce(nullif(btrim(p.full_name), ''), 'A member') into who from public.profiles p where p.id = new.sender_id;
    insert into public.member_notifications (user_id, kind, title, body, url)
    select u, 'message', left(coalesce(who, 'A member') || ' mentioned you in ' || coalesce(gname, 'a group'), 140), null,
           '/messages/g/' || new.group_id || '#m-' || new.id
    from unnest(new.mentions) u
    join public.group_members gm on gm.group_id = new.group_id and gm.user_id = u and gm.status = 'active' and gm.notify <> 'off'
    where not public.is_blocked_between(u, new.sender_id);
  end if;
  return null;
end $$;
drop trigger if exists group_messages_after on public.group_messages;
create trigger group_messages_after after insert on public.group_messages for each row execute function public.group_messages_after();

create table if not exists public.group_message_reactions (
  message_id uuid not null references public.group_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏', '🔥')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.group_message_reactions enable row level security;
revoke all on public.group_message_reactions from anon, authenticated;
grant select on public.group_message_reactions to authenticated;
drop policy if exists group_message_reactions_read on public.group_message_reactions;
create policy group_message_reactions_read on public.group_message_reactions for select to authenticated
  using (exists (select 1 from public.group_messages m where m.id = message_id and public.can_read_group_chat(m.group_id)));

-- Live updates. Realtime checks row level security for every message it sends, so a member who leaves, is removed
-- or is blocked stops getting new messages at once. Skipped quietly on a database without Realtime.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_messages') then
      alter publication supabase_realtime add table public.group_messages;
    end if;
  end if;
end $$;

-- Typing and "reacted" signals on the private channel "group:<id>": only people who may read the group.
create or replace function public.can_use_group_channel(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and p_topic ~ '^group:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and public.can_read_group_chat(substring(p_topic from 7)::uuid);
$$;
revoke all on function public.can_use_group_channel(text) from public, anon;
grant execute on function public.can_use_group_channel(text) to authenticated;
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists flameph_group_listen on realtime.messages';
    execute $p$create policy flameph_group_listen on realtime.messages for select to authenticated
      using (realtime.topic() like 'group:%' and public.can_use_group_channel(realtime.topic()))$p$;
    execute 'drop policy if exists flameph_group_send on realtime.messages';
    execute $p$create policy flameph_group_send on realtime.messages for insert to authenticated
      with check (realtime.topic() like 'group:%' and public.can_use_group_channel(realtime.topic()))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Actions (each one checks who is asking).
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.group_new_code() returns text
language sql volatile set search_path = public, extensions as $$
  select translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/=', '-_');
$$;
revoke all on function public.group_new_code() from public, anon, authenticated;

-- Make a group chat. The maker is its owner. At most 10 new groups a day.
create or replace function public.create_group_chat(p_name text, p_private boolean default false, p_about text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if me is null or not public.member_is_active(me) then raise exception 'not_active_member'; end if;
  if public.member_is_muted(me) then raise exception 'moderator_mute'; end if;
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'name_length'; end if;
  if public.moderation_text_check(nm) = 'block' then raise exception 'blocked_words'; end if;
  if (select count(*) from public.community_groups c where c.created_by = me and c.kind = 'chat' and c.created_at > now() - interval '1 day') >= 10 then
    raise exception 'new_group_limit';
  end if;
  insert into public.community_groups (slug, kind, name, created_by, privacy, invite_code, invite_on, about)
    values ('chat-' || replace(gen_random_uuid()::text, '-', ''), 'chat', nm, me,
            case when p_private then 'private' else 'open' end, public.group_new_code(), true,
            nullif(left(btrim(coalesce(p_about, '')), 300), ''))
    returning id into g;
  insert into public.group_members (group_id, user_id, role, status, last_read_at) values (g, me, 'owner', 'active', clock_timestamp());
  return g;
end $$;
revoke all on function public.create_group_chat(text, boolean, text) from public, anon;
grant execute on function public.create_group_chat(text, boolean, text) to authenticated;

-- What an invite link opens (name, size, private or not), without joining. Nothing if the link is off or wrong.
create or replace function public.group_by_invite(p_code text)
returns table (id uuid, name text, about text, privacy text, members int, my_status text)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.about, g.privacy,
    (select count(*)::int from public.group_members gm where gm.group_id = g.id and gm.status = 'active'),
    (select gm.status from public.group_members gm where gm.group_id = g.id and gm.user_id = auth.uid())
  from public.community_groups g
  where auth.uid() is not null and g.kind = 'chat' and g.invite_on and g.invite_code = p_code
    and not exists (select 1 from public.group_bans b where b.group_id = g.id and b.user_id = auth.uid());
$$;
revoke all on function public.group_by_invite(text) from public, anon;
grant execute on function public.group_by_invite(text) to authenticated;

-- Join with an invite link. Open group: in at once. Private group: waits for an admin. Returns 'active' or 'pending'.
create or replace function public.join_group_by_invite(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g public.community_groups; st text; n int;
begin
  if me is null or not public.member_is_active(me) then raise exception 'not_active_member'; end if;
  select * into g from public.community_groups c where c.kind = 'chat' and c.invite_code = p_code for update;
  if g.id is null or not g.invite_on then raise exception 'invite_off'; end if;
  if exists (select 1 from public.group_bans b where b.group_id = g.id and b.user_id = me) then raise exception 'invite_off'; end if;
  select gm.status into st from public.group_members gm where gm.group_id = g.id and gm.user_id = me;
  if st is not null then return st; end if;
  select count(*) into n from public.group_members gm where gm.group_id = g.id;
  if n >= 256 then raise exception 'group_full'; end if;
  st := case when g.privacy = 'private' then 'pending' else 'active' end;
  insert into public.group_members (group_id, user_id, role, status, last_read_at) values (g.id, me, 'member', st, now());
  return st;
end $$;
revoke all on function public.join_group_by_invite(text) from public, anon;
grant execute on function public.join_group_by_invite(text) to authenticated;

-- Admins: approve or turn down a join request.
create or replace function public.decide_group_request(p_group uuid, p_user uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_group_role(p_group), '') not in ('owner', 'admin') then raise exception 'admins_only'; end if;
  if p_approve then
    if (select count(*) from public.group_members gm where gm.group_id = p_group and gm.status = 'active') >= 256 then raise exception 'group_full'; end if;
    update public.group_members set status = 'active', last_read_at = clock_timestamp() where group_id = p_group and user_id = p_user and status = 'pending';
  else
    delete from public.group_members where group_id = p_group and user_id = p_user and status = 'pending';
  end if;
  if not found then raise exception 'not_found'; end if;
end $$;
revoke all on function public.decide_group_request(uuid, uuid, boolean) from public, anon;
grant execute on function public.decide_group_request(uuid, uuid, boolean) to authenticated;

-- Admins: turn the invite link on or off, or make a new one (the old link stops working).
create or replace function public.set_group_invite(p_group uuid, p_on boolean, p_new_code boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare code text;
begin
  if not exists (select 1 from public.community_groups g where g.id = p_group and g.kind = 'chat') then raise exception 'not_found'; end if;
  if coalesce(public.my_group_role(p_group), '') not in ('owner', 'admin') then raise exception 'admins_only'; end if;
  update public.community_groups set invite_on = p_on,
    invite_code = case when p_new_code or invite_code is null then public.group_new_code() else invite_code end
  where id = p_group returning invite_code into code;
  return case when p_on then code else null end;
end $$;
revoke all on function public.set_group_invite(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_group_invite(uuid, boolean, boolean) to authenticated;

-- Admins: the current invite code (null when the link is off).
create or replace function public.group_invite_code(p_group uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when g.invite_on then g.invite_code end from public.community_groups g
  where g.id = p_group and g.kind = 'chat' and coalesce(public.my_group_role(p_group), '') in ('owner', 'admin');
$$;
revoke all on function public.group_invite_code(uuid) from public, anon;
grant execute on function public.group_invite_code(uuid) to authenticated;

-- Owner: make a member an admin, or an admin a member again.
create or replace function public.set_group_role(p_group uuid, p_user uuid, p_admin boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_group_role(p_group), '') <> 'owner' then raise exception 'owner_only'; end if;
  update public.group_members set role = case when p_admin then 'admin' else 'member' end
    where group_id = p_group and user_id = p_user and status = 'active' and role <> 'owner';
  if not found then raise exception 'not_found'; end if;
end $$;
revoke all on function public.set_group_role(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_group_role(uuid, uuid, boolean) to authenticated;

-- Admins: remove someone (and, with p_block, stop them coming back). Admins can remove members; only the owner can
-- remove an admin; nobody can remove the owner. Takes effect at once.
create or replace function public.remove_group_member(p_group uuid, p_user uuid, p_block boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare mine text := public.my_group_role(p_group); theirs text;
begin
  if coalesce(mine, '') not in ('owner', 'admin') then raise exception 'admins_only'; end if;
  if p_user = auth.uid() then raise exception 'use_leave'; end if;
  select role into theirs from public.group_members where group_id = p_group and user_id = p_user;
  if theirs = 'owner' or (theirs = 'admin' and mine <> 'owner') then raise exception 'owner_only'; end if;
  delete from public.group_members where group_id = p_group and user_id = p_user;
  if p_block then
    insert into public.group_bans (group_id, user_id, banned_by) values (p_group, p_user, auth.uid()) on conflict do nothing;
  end if;
end $$;
revoke all on function public.remove_group_member(uuid, uuid, boolean) from public, anon;
grant execute on function public.remove_group_member(uuid, uuid, boolean) to authenticated;

-- Admins: let a blocked person be invited again.
create or replace function public.unblock_group_member(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_group_role(p_group), '') not in ('owner', 'admin') then raise exception 'admins_only'; end if;
  delete from public.group_bans where group_id = p_group and user_id = p_user;
end $$;
revoke all on function public.unblock_group_member(uuid, uuid) from public, anon;
grant execute on function public.unblock_group_member(uuid, uuid) to authenticated;

-- Leave. An owner who leaves hands the group to the longest-serving admin, or else the longest-serving member.
create or replace function public.leave_group_chat(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); was text; heir uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  delete from public.group_members where group_id = p_group and user_id = me returning role into was;
  if was is null then return; end if;
  if was = 'owner' then
    select gm.user_id into heir from public.group_members gm where gm.group_id = p_group and gm.status = 'active'
      order by (gm.role = 'admin') desc, gm.joined_at limit 1;
    if heir is not null then update public.group_members set role = 'owner' where group_id = p_group and user_id = heir; end if;
  end if;
end $$;
revoke all on function public.leave_group_chat(uuid) from public, anon;
grant execute on function public.leave_group_chat(uuid) to authenticated;

-- My alerts for a group: 'all', 'mentions' (only when someone @mentions me) or 'off'.
create or replace function public.set_group_notify(p_group uuid, p_mode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_mode not in ('all', 'mentions', 'off') then raise exception 'invalid_mode'; end if;
  update public.group_members set notify = p_mode where group_id = p_group and user_id = auth.uid();
  if not found then
    -- Channels and chapter groups may have no row for a reader yet: one is kept just for the alert choice.
    if not exists (select 1 from public.community_groups g where g.id = p_group and g.kind in ('channel', 'chapter')) or public.my_group_role(p_group) is null then
      raise exception 'not_found';
    end if;
    insert into public.group_members (group_id, user_id, role, status, notify) values (p_group, auth.uid(), 'member', 'active', p_mode)
      on conflict (group_id, user_id) do update set notify = excluded.notify;
  end if;
end $$;
revoke all on function public.set_group_notify(uuid, text) from public, anon;
grant execute on function public.set_group_notify(uuid, text) to authenticated;

create or replace function public.mark_group_read(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_read_group_chat(p_group) then return; end if;
  update public.group_members set last_read_at = clock_timestamp() where group_id = p_group and user_id = auth.uid();
  if not found and exists (select 1 from public.community_groups g where g.id = p_group and g.kind in ('channel', 'chapter')) then
    insert into public.group_members (group_id, user_id, role, status, last_read_at) values (p_group, auth.uid(), 'member', 'active', clock_timestamp())
      on conflict (group_id, user_id) do update set last_read_at = clock_timestamp();
  end if;
end $$;
revoke all on function public.mark_group_read(uuid) from public, anon;
grant execute on function public.mark_group_read(uuid) to authenticated;

-- React (or change or take back a reaction; p_emoji null takes it back).
create or replace function public.react_group_message(p_message uuid, p_emoji text) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select m.group_id into g from public.group_messages m where m.id = p_message and m.removed_at is null and m.hidden_at is null;
  if g is null or not public.can_read_group_chat(g) then raise exception 'not_found'; end if;
  if p_emoji is null then
    delete from public.group_message_reactions where message_id = p_message and user_id = auth.uid();
  else
    insert into public.group_message_reactions (message_id, user_id, emoji) values (p_message, auth.uid(), p_emoji)
      on conflict (message_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end $$;
revoke all on function public.react_group_message(uuid, text) from public, anon;
grant execute on function public.react_group_message(uuid, text) to authenticated;

-- The sender: edit within 15 minutes, or remove.
create or replace function public.edit_group_message(p_message uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare b text := btrim(coalesce(p_body, ''));
begin
  if char_length(b) < 1 or char_length(b) > 2000 then raise exception 'message_length'; end if;
  if public.moderation_text_check(b) = 'block' then raise exception 'blocked_words'; end if;
  update public.group_messages set body = b, edited_at = now()
    where id = p_message and sender_id = auth.uid() and removed_at is null and hidden_at is null
      and created_at > now() - interval '15 minutes' and public.can_read_group_chat(group_id);
  if not found then raise exception 'edit_window'; end if;
end $$;
revoke all on function public.edit_group_message(uuid, text) from public, anon;
grant execute on function public.edit_group_message(uuid, text) to authenticated;

create or replace function public.remove_group_message(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.moderation_reports r where r.target_type = 'group_message' and r.target_id = p_message and r.status = 'open') then
    raise exception 'under_review';
  end if;
  update public.group_messages set removed_at = now(), body = '(removed)', mentions = '{}'
    where id = p_message and sender_id = auth.uid() and removed_at is null;
  if not found then raise exception 'not_found'; end if;
  delete from public.group_message_reactions where message_id = p_message;
end $$;
revoke all on function public.remove_group_message(uuid) from public, anon;
grant execute on function public.remove_group_message(uuid) to authenticated;

-- Group admins: hide (or show again) a message in their own group. Logged like other moderation steps.
create or replace function public.hide_group_message(p_message uuid, p_hide boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare m public.group_messages;
begin
  select * into m from public.group_messages where id = p_message;
  if m.id is null or coalesce(public.my_group_role(m.group_id), '') not in ('owner', 'admin') then raise exception 'admins_only'; end if;
  update public.group_messages set hidden_at = case when p_hide then now() end, hidden_by = case when p_hide then auth.uid() end where id = p_message;
  insert into public.moderation_actions (actor_id, actor_role, action, target_type, target_id, target_owner_id, note)
    values (auth.uid(), 'admin', case when p_hide then 'hide_in_group' else 'override' end, 'group_message', m.id, m.sender_id, 'Group admin');
end $$;
revoke all on function public.hide_group_message(uuid, boolean) from public, anon;
grant execute on function public.hide_group_message(uuid, boolean) to authenticated;

-- The signed-in member's group chats and channels for the Messages list, newest first, with unread counts and
-- whether anything unread mentions them. Bounded to 100.
create or replace function public.my_group_chats()
returns table (id uuid, kind text, name text, privacy text, my_role text, my_status text, notify text,
               last_message_at timestamptz, unread int, mentioned boolean, members int)
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gm.status as st, gm.notify as nt, gm.last_read_at as lr, gm.joined_at as ja
    from public.community_groups g
    left join public.group_members gm on gm.group_id = g.id and gm.user_id = auth.uid()
    where auth.uid() is not null and public.member_is_active(auth.uid())
      and ((g.kind = 'chat' and gm.user_id is not null)
           or (g.kind in ('channel', 'chapter') and public.my_group_role(g.id) is not null))
      and not exists (select 1 from public.group_bans b where b.group_id = g.id and b.user_id = auth.uid())
    order by coalesce(g.last_message_at, g.created_at) desc
    limit 100
  )
  select mi.id, mi.kind, mi.name, mi.privacy, public.my_group_role(mi.id), coalesce(mi.st, 'active'), coalesce(mi.nt, 'all'), mi.last_message_at,
    case when coalesce(mi.st, 'active') <> 'active' then 0 else (
      select count(*)::int from (select 1 from public.group_messages m
        where m.group_id = mi.id and m.sender_id <> auth.uid() and m.removed_at is null and m.hidden_at is null
          and m.created_at > coalesce(mi.lr, mi.ja, mi.created_at)
          and not public.is_blocked_between(auth.uid(), m.sender_id)
        limit 100) x) end,
    coalesce(mi.st, 'active') = 'active' and exists (select 1 from public.group_messages m
      where m.group_id = mi.id and m.mentions @> array[auth.uid()] and m.removed_at is null and m.hidden_at is null
        and m.created_at > coalesce(mi.lr, mi.ja, mi.created_at)),
    case when mi.kind = 'channel' then null else (select count(*)::int from public.group_members gm where gm.group_id = mi.id and gm.status = 'active') end
  from mine mi;
$$;
revoke all on function public.my_group_chats() from public, anon;
grant execute on function public.my_group_chats() to authenticated;

-- Members of a group chat with their names, for the members screen and @mentions (people who may see them only).
create or replace function public.group_chat_members(p_group uuid)
returns table (user_id uuid, full_name text, role text, status text, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  select gm.user_id, coalesce(nullif(btrim(p.full_name), ''), 'FLAME PH member'), gm.role, gm.status, gm.joined_at
  from public.group_members gm join public.profiles p on p.id = gm.user_id
  where gm.group_id = p_group
    and exists (select 1 from public.community_groups g where g.id = p_group and g.kind in ('chat', 'chapter'))
    and public.can_read_group_chat(p_group)
    and (gm.status = 'active' or coalesce(public.my_group_role(p_group), '') in ('owner', 'admin'))
  order by (gm.role = 'owner') desc, (gm.role = 'admin') desc, gm.status, p.full_name
  limit 300;
$$;
revoke all on function public.group_chat_members(uuid) from public, anon;
grant execute on function public.group_chat_members(uuid) to authenticated;

-- A chapter's leader (or an admin) opens the chapter's announcement channel. Returns its id.
create or replace function public.open_chapter_channel(p_chapter uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid; ch record;
begin
  if not (public.is_admin() or exists (select 1 from public.roles r where r.user_id = auth.uid() and r.role = 'chapter_leader' and r.chapter_id = p_chapter)) then
    raise exception 'admins_only';
  end if;
  select id into g from public.community_groups where channel_chapter = p_chapter;
  if g is not null then return g; end if;
  select c.id, c.name, c.slug into ch from public.chapters c where c.id = p_chapter;
  if ch.id is null then raise exception 'not_found'; end if;
  insert into public.community_groups (slug, kind, name, channel_chapter, created_by)
    values ('channel-' || coalesce(ch.slug, ch.id::text), 'channel', left(ch.name || ' announcements', 120), ch.id, auth.uid())
    on conflict do nothing returning id into g;
  if g is null then select id into g from public.community_groups where channel_chapter = p_chapter; end if;
  return g;
end $$;
revoke all on function public.open_chapter_channel(uuid) from public, anon;
grant execute on function public.open_chapter_channel(uuid) to authenticated;

-- Every published chapter gets its group (as join_group already does on the first join), so its members can chat.
insert into public.community_groups (slug, kind, name, chapter_id)
  select 'chapter-' || coalesce(c.slug, c.id::text), 'chapter', c.name, c.id
  from public.chapters c
  where c.published and not exists (select 1 from public.community_groups g where g.chapter_id = c.id)
on conflict do nothing;

-- The HQ channel (every active member reads it) and a channel for every published chapter.
insert into public.community_groups (slug, kind, name, priority, about)
  select 'flame-ph-hq', 'channel', 'FLAME PH HQ announcements', true, 'News and announcements from FLAME PH HQ for every member.'
  where not exists (select 1 from public.community_groups g where g.kind = 'channel' and g.channel_chapter is null)
on conflict (slug) do nothing;
insert into public.community_groups (slug, kind, name, channel_chapter)
  select 'channel-' || coalesce(c.slug, c.id::text), 'channel', left(c.name || ' announcements', 120), c.id
  from public.chapters c
  where c.published and not exists (select 1 from public.community_groups g where g.channel_chapter = c.id)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. Reports on group messages go to the existing queue (chapter groups and channels: that chapter's queue).
--    The three functions below are 0022's, with a 'group_message' branch added; nothing else in them changes.
-- ---------------------------------------------------------------------------------------------------------------
alter table public.moderation_reports drop constraint if exists moderation_reports_target_type_check;
alter table public.moderation_reports add constraint moderation_reports_target_type_check
  check (target_type in ('post', 'comment', 'member', 'listing', 'message', 'record', 'group_message'));

create or replace function public.moderation_reports_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); system boolean := new.reason = 'automatic' and pg_trigger_depth() > 1; rec public.transaction_records;
  gm public.group_messages; grp public.community_groups;
begin
  if system or (me is null and current_user in ('postgres', 'service_role', 'supabase_admin')) then
    new.reporter_id := null;
  else
    if me is null then raise exception 'not_signed_in'; end if;
    if not public.member_is_active(me) then raise exception 'not_active_member'; end if;
    if new.reason = 'automatic' then raise exception 'invalid_reason'; end if;
    new.reporter_id := me;
    if (select count(*) from public.moderation_reports r where r.reporter_id = me and r.created_at > now() - interval '1 day') >= 20 then
      raise exception 'report_rate_limit';
    end if;
  end if;
  -- Who owns what is reported, and where it lives (for the chapter queue). Never taken from the reporter.
  if new.target_type = 'post' then
    select p.author_id, p.chapter_id, p.group_id into new.target_owner_id, new.chapter_id, new.group_id from public.feed_posts p where p.id = new.target_id;
  elsif new.target_type = 'comment' then
    select c.author_id, p.chapter_id, p.group_id into new.target_owner_id, new.chapter_id, new.group_id
      from public.feed_comments c join public.feed_posts p on p.id = c.post_id where c.id = new.target_id;
  elsif new.target_type = 'member' then
    select p.id, p.chapter_id, null into new.target_owner_id, new.chapter_id, new.group_id from public.profiles p where p.id = new.target_id;
  elsif new.target_type = 'listing' then
    select b.owner_id, b.chapter_id, null into new.target_owner_id, new.chapter_id, new.group_id from public.businesses b where b.id = new.target_id;
  elsif new.target_type = 'message' then
    -- Only someone in the conversation can report a message. Messages are private: no chapter, so admins handle them.
    select m.sender_id, null, null into new.target_owner_id, new.chapter_id, new.group_id
      from public.direct_messages m join public.conversations c on c.id = m.conversation_id
      where m.id = new.target_id and (new.reporter_id is null or new.reporter_id in (c.member_a, c.member_b));
  elsif new.target_type = 'group_message' then
    -- Only someone who can read the group can report. A chapter's group or channel goes to that chapter's queue; a
    -- member's own group chat is in no chapter, so the FLAME PH admins handle it (chapter officers never see it).
    select * into gm from public.group_messages m where m.id = new.target_id;
    if gm.id is null or (new.reporter_id is not null and not public.can_read_group_chat(gm.group_id)) then raise exception 'not_found'; end if;
    select * into grp from public.community_groups g where g.id = gm.group_id;
    new.target_owner_id := gm.sender_id;
    if grp.kind = 'chapter' then new.chapter_id := grp.chapter_id; new.group_id := grp.id;
    elsif grp.kind = 'channel' and grp.channel_chapter is not null then new.chapter_id := grp.channel_chapter; new.group_id := null;
    else new.chapter_id := null; new.group_id := null; end if;
  elsif new.target_type = 'record' then
    -- A dispute: only one of the two members can file it. The record is held (not counted) until a moderator decides.
    select * into rec from public.transaction_records t where t.id = new.target_id for update;
    if rec.id is null or new.reporter_id is null or new.reporter_id not in (rec.requester_id, rec.provider_id) then raise exception 'not_found'; end if;
    if rec.status not in ('in_progress', 'pending', 'confirmed') then raise exception 'record_locked'; end if;
    new.target_owner_id := case when new.reporter_id = rec.requester_id then rec.provider_id else rec.requester_id end;
    new.chapter_id := null; new.group_id := null;
    update public.transaction_records set held_status = status, status = 'disputed', disputed_by = new.reporter_id, disputed_at = now()
      where id = rec.id;
  else
    raise exception 'not_available_yet';
  end if;
  if new.target_owner_id is null then raise exception 'not_found'; end if;
  if new.reporter_id is not null and new.target_owner_id = new.reporter_id then raise exception 'own_content'; end if;
  new.details := nullif(btrim(coalesce(new.details, '')), '');
  new.status := 'open';
  new.created_at := now();
  new.due_at := now() + interval '24 hours';
  new.resolved_at := null; new.resolved_by := null; new.resolution := null;
  -- Nothing in a chapter or group: no chapter head can take it, so it goes straight to the admin queue.
  if new.chapter_id is null and new.group_id is null then
    new.escalated_at := now(); new.escalation_reason := 'no_chapter';
  else
    new.escalated_at := null; new.escalation_reason := null;
  end if;
  return new;
end $$;

create or replace function public.report_previews(ids uuid[]) returns table (report_id uuid, owner_name text, preview text, link text)
language sql stable security definer set search_path = public as $$
  select r.id,
    coalesce(
      (select b.name from public.businesses b where b.owner_id = r.target_owner_id and b.published order by b.created_at limit 1),
      (select p.full_name from public.profiles p where p.id = r.target_owner_id), 'FLAME PH member'),
    case r.target_type
      when 'post' then (select left(p.body, 400) from public.feed_posts p where p.id = r.target_id)
      when 'comment' then (select left(c.body, 400) from public.feed_comments c where c.id = r.target_id)
      when 'listing' then (select b.name || coalesce(' · ' || b.sector, '') from public.businesses b where b.id = r.target_id)
      when 'member' then (select p.full_name from public.profiles p where p.id = r.target_id)
      when 'message' then (select 'Private message: ' || left(m.body, 400) from public.direct_messages m where m.id = r.target_id)
      when 'group_message' then (select 'Group message in ' || g.name || ': ' || left(m.body, 400)
          from public.group_messages m join public.community_groups g on g.id = m.group_id where m.id = r.target_id)
      when 'record' then (select 'Record, ' || to_char(t.deal_date, 'Mon DD, YYYY') || ' · ' || t.category || ': ' || t.description
          || coalesce(' · amount typed: ' || t.amount::text, '') || ' · ' || coalesce(t.held_status, t.status)
          || case when t.requester_confirmed_at is not null and t.provider_confirmed_at is not null then ' (both confirmed)'
                  when t.requester_confirmed_at is not null or t.provider_confirmed_at is not null then ' (one side confirmed)' else '' end
        from public.transaction_records t where t.id = r.target_id)
    end,
    case r.target_type
      when 'post' then '/posts/' || r.target_id
      when 'comment' then (select '/posts/' || c.post_id || '#comment-' || c.id from public.feed_comments c where c.id = r.target_id)
      when 'listing' then (select '/members/' || b.slug from public.businesses b where b.id = r.target_id)
      when 'member' then (select '/members/' || b.slug from public.businesses b where b.owner_id = r.target_id and b.published order by b.created_at limit 1)
      when 'message' then (select '/members/' || b.slug from public.businesses b where b.owner_id = r.target_owner_id and b.published order by b.created_at limit 1)
      when 'group_message' then (select '/members/' || b.slug from public.businesses b where b.owner_id = r.target_owner_id and b.published order by b.created_at limit 1)
      when 'record' then '/records/' || r.target_id
    end
  from public.moderation_reports r
  where r.id = any (ids[1:100])
    and r.target_owner_id is distinct from auth.uid()
    and (public.mod_level() >= 2 or (public.mod_level() = 1 and public.in_chapter_scope(r.chapter_id, r.group_id)));
$$;
revoke all on function public.report_previews(uuid[]) from public;
grant execute on function public.report_previews(uuid[]) to authenticated;

-- moderate(): 0022's, plus "Hide in group" and "Hide" for group messages.
create or replace function public.moderate(p_report uuid, p_action text, p_note text default null, p_days int default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  lvl int := public.mod_level();
  r public.moderation_reports;
  post_group uuid;
  until_at timestamptz;
  aid bigint;
  allowed text[];
begin
  if me is null or lvl = 0 then raise exception 'not_moderator'; end if;
  select * into r from public.moderation_reports where id = p_report for update;
  if r.id is null then raise exception 'not_found'; end if;
  if r.target_owner_id = me then raise exception 'own_business'; end if;
  if r.target_type = 'listing' and exists (select 1 from public.businesses b where b.id = r.target_id and b.owner_id = me) then raise exception 'own_business'; end if;
  if r.target_type = 'record' and exists (select 1 from public.transaction_records t where t.id = r.target_id and me in (t.requester_id, t.provider_id)) then raise exception 'own_business'; end if;
  if lvl = 1 and not public.in_chapter_scope(r.chapter_id, r.group_id) then raise exception 'out_of_scope'; end if;
  allowed := case lvl
    when 1 then array['dismiss', 'hide_in_group', 'warn', 'mute_7d']
    when 2 then array['dismiss', 'hide_in_group', 'warn', 'mute_7d', 'hide', 'mute', 'suspend', 'verify', 'remove_listing', 'void_record', 'keep_record']
    else array['dismiss', 'hide_in_group', 'warn', 'mute_7d', 'hide', 'mute', 'suspend', 'verify', 'remove_listing', 'ban', 'void_record', 'keep_record'] end;
  if not p_action = any(allowed) then raise exception 'not_allowed_for_role'; end if;
  p_note := nullif(left(btrim(coalesce(p_note, '')), 500), '');

  if p_action = 'hide_in_group' then
    if r.target_type = 'post' then
      update public.feed_posts set group_hidden = true where id = r.target_id and group_id is not null returning group_id into post_group;
    elsif r.target_type = 'comment' then
      select p.group_id into post_group from public.feed_comments c join public.feed_posts p on p.id = c.post_id where c.id = r.target_id;
      if post_group is not null then update public.feed_comments set status = 'hidden' where id = r.target_id; end if;
    elsif r.target_type = 'group_message' then
      update public.group_messages set hidden_at = now(), hidden_by = me where id = r.target_id returning group_id into post_group;
    end if;
    if post_group is null then raise exception 'not_in_a_group'; end if;
  elsif p_action = 'hide' then
    if r.target_type = 'post' then update public.feed_posts set status = 'hidden' where id = r.target_id;
    elsif r.target_type = 'comment' then update public.feed_comments set status = 'hidden' where id = r.target_id;
    elsif r.target_type = 'message' then update public.direct_messages set hidden_at = now() where id = r.target_id;
    elsif r.target_type = 'group_message' then update public.group_messages set hidden_at = now(), hidden_by = me where id = r.target_id;
    else raise exception 'not_a_post'; end if;
  elsif p_action in ('mute_7d', 'mute') then
    until_at := now() + make_interval(days => case when p_action = 'mute_7d' then 7 else greatest(1, least(coalesce(p_days, 7), 30)) end);
  elsif p_action = 'suspend' or p_action = 'ban' then
    if exists (select 1 from public.roles x where x.user_id = r.target_owner_id and x.role in ('super_admin', 'admin')) and lvl < 3 then raise exception 'not_allowed_for_role'; end if;
    update public.profiles set status = 'suspended' where id = r.target_owner_id;
    update public.businesses set published = false, publication_status = 'unpublished' where owner_id = r.target_owner_id;
  elsif p_action = 'remove_listing' then
    if r.target_type <> 'listing' then raise exception 'not_a_listing'; end if;
    update public.businesses set published = false, publication_status = 'unpublished', lifecycle_status = 'suspended' where id = r.target_id;
  elsif p_action = 'verify' then
    if r.target_type = 'listing' then update public.businesses set verified = true, verification_status = 'approved' where id = r.target_id; end if;
  elsif p_action = 'void_record' then
    if r.target_type <> 'record' then raise exception 'not_a_record'; end if;
    update public.transaction_records set status = 'voided', voided_at = now(), voided_by = me, void_note = p_note where id = r.target_id;
  elsif p_action = 'keep_record' or (p_action = 'dismiss' and r.target_type = 'record') then
    if r.target_type <> 'record' then raise exception 'not_a_record'; end if;
    perform public.release_record(r.target_id);
  end if;

  insert into public.moderation_actions (report_id, actor_id, actor_role, action, target_type, target_id, target_owner_id, note, until)
    values (r.id, me, public.mod_role_name(lvl), p_action, r.target_type, r.target_id, r.target_owner_id, p_note, until_at)
    returning id into aid;
  if p_action in ('mute_7d', 'mute') then
    insert into public.member_restrictions (user_id, kind, until, action_id) values (r.target_owner_id, 'mute', until_at, aid);
  elsif p_action = 'ban' then
    insert into public.member_restrictions (user_id, kind, until, action_id) values (r.target_owner_id, 'ban', null, aid);
  end if;
  update public.moderation_reports
    set status = case when p_action = 'dismiss' then 'dismissed' else 'actioned' end,
        resolved_at = now(), resolved_by = me, resolution = p_action
    where id = r.id;
  return aid;
end $$;
revoke all on function public.moderate(uuid, text, text, int) from public;
grant execute on function public.moderate(uuid, text, text, int) to authenticated;

-- Existing members of existing groups become plain, active members (the defaults above); nobody gains a role.
-- (No update needed: the new columns' defaults already say exactly that.)

commit;
