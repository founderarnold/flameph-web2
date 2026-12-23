-- 0071: Team inbox for businesses (FLAME PH Chat, Phase 5; owner's brief, 23 Dec 2026).
--
-- The Business inbox becomes a shared inbox: a business's staff answer customer chats together without stepping on
-- each other. Reuses the existing tables: businesses (the business and its page, owned by a FLAME PH business owner),
-- conversations and direct_messages (the chat itself, with photos, replies, reactions, typing and "Seen"),
-- conversation_settings (each person's pin and mute), transaction_records and service_quotes (the real records behind
-- record cards). Nothing is deleted or renamed. Existing chats are not changed.
--
--   1. Staff with roles. The owner (businesses.owner_id) is always on the team. 'manager': adds and removes agents,
--      branches, quick replies and the greeting / away message, assigns any chat, sees the report. 'agent': sees ONLY
--      chats assigned to them or to their branch. A person must accept the invitation before they see anything.
--      business_branches: a business's branches (e.g. "Lipa", "Tanauan"). A chat and an agent can belong to one.
--   2. A business chat is a conversation with business_id and customer_id set. It is still between the customer and the
--      owner (member_a / member_b), so everything from Phases 1 to 3 keeps working. A customer's personal chat with the
--      owner stays separate and private: the team never sees it. For that, the one-chat-per-pair rule now applies to
--      personal chats only (a unique index replaces the conversations_pair constraint with the same rule for every row
--      that is not a business chat).
--   3. One person answers at a time: a chat is assigned to one person. The first to reply is assigned automatically.
--      While it is assigned to someone else, the database refuses your message ('assigned_to_other'). Take over
--      (managers and the owner at any time; agents after 15 quiet minutes) and hand over are recorded for the team.
--   4. Labels (new, quoted, paid, done) and a follow-up reminder (a date and a short note) on each chat.
--   5. business_chat_notes: notes only the team can see (and the handover events). The customer can never read them.
--   6. business_saved_replies: quick replies with an optional shortcut ("/price", "/hours").
--   7. business_inbox_settings: opening hours (Manila time), a greeting for a customer's first message and an away
--      message outside opening hours (at most once in 12 hours per chat). Sent automatically, marked as automatic.
--   8. chat_record_cards: quote and order cards with the exact amount, currency, reference and status, written only by
--      the database from the real FLAME PH record (service_quotes, transaction_records) and kept in step with it.
--      Nobody can create or change a card from the chat. 'payment' is allowed for a future source; FLAME PH itself
--      never takes payments.
--   9. A small report for the owner and managers: chats, chats answered, and the average time to the first reply.
--  10. A private live channel "bizteam:<chat id>" for "Ana is writing a reply" and "notes changed", team only.
--
-- Undo: supabase/rollback/0071_team_inbox_undo.sql. Tests (local copy only): supabase/tests/0071-database-tests.sql.

begin;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Branches and staff.
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.business_branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (business_id, name)
);

create table if not exists public.business_team_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'agent' check (role in ('manager', 'agent')),
  status text not null default 'invited' check (status in ('invited', 'active')),
  branch_id uuid references public.business_branches(id) on delete set null,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  primary key (business_id, user_id)
);
create index if not exists business_team_members_user on public.business_team_members (user_id);

-- 'owner', 'manager' or 'agent' for the signed-in member, or null. Invited people who have not accepted get null.
create or replace function public.business_team_role(p_business uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null or p_business is null then null
    when exists (select 1 from public.businesses b where b.id = p_business and b.owner_id = auth.uid()) then 'owner'
    else (select t.role from public.business_team_members t
           where t.business_id = p_business and t.user_id = auth.uid() and t.status = 'active')
  end;
$$;
revoke all on function public.business_team_role(uuid) from public, anon;
grant execute on function public.business_team_role(uuid) to authenticated;

-- The same question for any member (used inside the functions below only).
create or replace function public.business_role_of(p_business uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_user is null or p_business is null then null
    when exists (select 1 from public.businesses b where b.id = p_business and b.owner_id = p_user) then 'owner'
    else (select t.role from public.business_team_members t
           where t.business_id = p_business and t.user_id = p_user and t.status = 'active')
  end;
$$;
revoke all on function public.business_role_of(uuid, uuid) from public, anon, authenticated;

-- May the signed-in member see this business chat? Owner and managers: every chat. Agents: only chats assigned to
-- them, or routed to their branch.
create or replace function public.can_see_business_chat(p_business uuid, p_branch uuid, p_assigned uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case public.business_team_role(p_business)
    when 'owner' then true
    when 'manager' then true
    when 'agent' then p_assigned = auth.uid()
      or (p_branch is not null and exists (select 1 from public.business_team_members t
            where t.business_id = p_business and t.user_id = auth.uid() and t.status = 'active' and t.branch_id = p_branch))
    else false
  end, false);
$$;
revoke all on function public.can_see_business_chat(uuid, uuid, uuid) from public, anon;
grant execute on function public.can_see_business_chat(uuid, uuid, uuid) to authenticated;

alter table public.business_branches enable row level security;
revoke all on public.business_branches from anon, authenticated;
grant select on public.business_branches to authenticated;
drop policy if exists business_branches_team on public.business_branches;
create policy business_branches_team on public.business_branches for select to authenticated
  using (public.business_team_role(business_id) is not null);

alter table public.business_team_members enable row level security;
revoke all on public.business_team_members from anon, authenticated;
grant select on public.business_team_members to authenticated;
drop policy if exists business_team_members_read on public.business_team_members;
-- The team sees its own list; an invited person sees their own invitation. Changes go through the functions below.
create policy business_team_members_read on public.business_team_members for select to authenticated
  using (user_id = auth.uid() or public.business_team_role(business_id) is not null);

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Business chats on the existing conversations table.
-- ---------------------------------------------------------------------------------------------------------------
alter table public.conversations
  add column if not exists business_id uuid references public.businesses(id) on delete set null,
  add column if not exists customer_id uuid references auth.users(id) on delete cascade,
  add column if not exists branch_id uuid references public.business_branches(id) on delete set null,
  add column if not exists assigned_to uuid references auth.users(id) on delete set null,
  add column if not exists assigned_at timestamptz,
  add column if not exists label text,
  add column if not exists label_at timestamptz,
  add column if not exists follow_up_at timestamptz,
  add column if not exists follow_up_note text,
  add column if not exists follow_up_by uuid references auth.users(id) on delete set null;
do $$ begin
  alter table public.conversations add constraint conversations_label_check check (label is null or label in ('new', 'quoted', 'paid', 'done'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.conversations add constraint conversations_follow_up_note_check check (follow_up_note is null or char_length(follow_up_note) <= 140);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.conversations add constraint conversations_customer_in_pair check (customer_id is null or customer_id in (member_a, member_b));
exception when duplicate_object then null; end $$;

-- One personal chat per pair, as before; one business chat per business and customer.
create unique index if not exists conversations_pair_personal on public.conversations (member_a, member_b) where customer_id is null;
create unique index if not exists conversations_business_customer on public.conversations (business_id, customer_id) where customer_id is not null;
alter table public.conversations drop constraint if exists conversations_pair;
create index if not exists conversations_business on public.conversations (business_id, last_message_at desc) where business_id is not null;

drop policy if exists conversations_team on public.conversations;
create policy conversations_team on public.conversations for select to authenticated
  using (business_id is not null and customer_id is not null and public.can_see_business_chat(business_id, branch_id, assigned_to));

-- In a conversation: one of the two members, or (in a business chat) staff who may see it.
create or replace function public.is_conversation_member(conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.conversations c
     where c.id = conv
       and (auth.uid() in (c.member_a, c.member_b)
            or (c.business_id is not null and c.customer_id is not null
                and public.can_see_business_chat(c.business_id, c.branch_id, c.assigned_to))));
$$;
revoke all on function public.is_conversation_member(uuid) from public, anon;
grant execute on function public.is_conversation_member(uuid) to authenticated;

-- Team side of a business chat: staff who may see it, never the customer.
create or replace function public.is_business_chat_staff(conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.conversations c
     where c.id = conv and c.business_id is not null and c.customer_id is not null and auth.uid() <> c.customer_id
       and public.can_see_business_chat(c.business_id, c.branch_id, c.assigned_to));
$$;
revoke all on function public.is_business_chat_staff(uuid) from public, anon;
grant execute on function public.is_business_chat_staff(uuid) to authenticated;

create or replace function public.can_use_conversation_channel(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and p_topic ~ '^conversation:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and public.is_conversation_member(substring(p_topic from 14)::uuid)
     and not exists (select 1 from public.conversations c
                  where c.id = substring(p_topic from 14)::uuid and public.is_blocked_between(c.member_a, c.member_b));
$$;
revoke all on function public.can_use_conversation_channel(text) from public, anon;
grant execute on function public.can_use_conversation_channel(text) to authenticated;

-- Personal chats: the same as 0021, except a business chat between the same two people is never returned here.
create or replace function public.start_conversation(p_other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); a uuid; b uuid; cid uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_other is null or p_other = me then raise exception 'not_found'; end if;
  a := least(me, p_other); b := greatest(me, p_other);
  select id into cid from public.conversations where member_a = a and member_b = b and customer_id is null;
  if cid is not null then return cid; end if;
  if not public.member_is_active(me) then raise exception 'not_active_member'; end if;
  if public.member_is_muted(me) then raise exception 'moderator_mute'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_other and p.status = 'active') then raise exception 'not_found'; end if;
  if public.is_blocked_between(me, p_other) then raise exception 'blocked'; end if;
  if (select count(*) from public.conversations c where c.started_by = me and c.created_at > now() - interval '1 day') >= 20 then
    raise exception 'new_conversation_limit';
  end if;
  insert into public.conversations (member_a, member_b, started_by) values (a, b, me)
    on conflict (member_a, member_b) where customer_id is null do nothing returning id into cid;
  if cid is null then select id into cid from public.conversations where member_a = a and member_b = b and customer_id is null; end if;
  return cid;
end $$;
revoke all on function public.start_conversation(uuid) from public, anon;
grant execute on function public.start_conversation(uuid) to authenticated;

-- A customer messages a business ("Chat with this business" on its page). Returns the chat's id.
create or replace function public.start_business_chat(p_business uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b public.businesses; cid uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into b from public.businesses where id = p_business;
  if b.id is null then raise exception 'not_found'; end if;
  select id into cid from public.conversations where business_id = b.id and customer_id = me;
  if cid is not null then return cid; end if;
  -- Only a business that is on the public directory, and not your own business or one you answer for.
  if not b.published or not exists (select 1 from public.profiles p where p.id = b.owner_id and p.status = 'active') then raise exception 'not_found'; end if;
  if public.business_team_role(b.id) is not null then raise exception 'own_business'; end if;
  if not public.member_is_active(me) then raise exception 'not_active_member'; end if;
  if public.member_is_muted(me) then raise exception 'moderator_mute'; end if;
  if public.is_blocked_between(me, b.owner_id) then raise exception 'blocked'; end if;
  if (select count(*) from public.conversations c where c.started_by = me and c.created_at > now() - interval '1 day') >= 20 then
    raise exception 'new_conversation_limit';
  end if;
  insert into public.conversations (member_a, member_b, started_by, business_id, customer_id, label, label_at)
    values (least(me, b.owner_id), greatest(me, b.owner_id), me, b.id, me, 'new', now())
    on conflict (business_id, customer_id) where customer_id is not null do nothing returning id into cid;
  if cid is null then select id into cid from public.conversations where business_id = b.id and customer_id = me; end if;
  return cid;
end $$;
revoke all on function public.start_business_chat(uuid) from public, anon;
grant execute on function public.start_business_chat(uuid) to authenticated;

-- The team answers a lead (an inquiry a signed-in member sent the business) in the team inbox. Owner and managers.
create or replace function public.open_business_chat_for_lead(p_inquiry uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); q public.business_inquiries; b public.businesses; cid uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into q from public.business_inquiries where id = p_inquiry;
  if q.id is null or q.business_id is null or q.from_user_id is null then raise exception 'not_found'; end if;
  if coalesce(public.business_team_role(q.business_id), '') not in ('owner', 'manager') then raise exception 'not_found'; end if;
  select * into b from public.businesses where id = q.business_id;
  if q.from_user_id = b.owner_id or public.business_role_of(b.id, q.from_user_id) is not null then raise exception 'not_found'; end if;
  select id into cid from public.conversations where business_id = b.id and customer_id = q.from_user_id;
  if cid is not null then return cid; end if;
  if not public.member_is_active(me) then raise exception 'not_active_member'; end if;
  if not public.member_is_active(q.from_user_id) then raise exception 'not_available'; end if;
  if public.is_blocked_between(q.from_user_id, b.owner_id) or public.is_blocked_between(q.from_user_id, me) then raise exception 'blocked'; end if;
  insert into public.conversations (member_a, member_b, started_by, business_id, customer_id, label, label_at)
    values (least(q.from_user_id, b.owner_id), greatest(q.from_user_id, b.owner_id), me, b.id, q.from_user_id, 'new', now())
    on conflict (business_id, customer_id) where customer_id is not null do nothing returning id into cid;
  if cid is null then select id into cid from public.conversations where business_id = b.id and customer_id = q.from_user_id; end if;
  -- The customer asked first, so this chat is not a message request for them.
  insert into public.conversation_settings (conversation_id, user_id, accepted_at) values (cid, q.from_user_id, now())
    on conflict (conversation_id, user_id) do update set accepted_at = coalesce(public.conversation_settings.accepted_at, now());
  return cid;
end $$;
revoke all on function public.open_business_chat_for_lead(uuid) from public, anon;
grant execute on function public.open_business_chat_for_lead(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Notes (before the send rules, which write handover events).
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.business_chat_notes (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  kind text not null default 'note' check (kind in ('note', 'event')),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists business_chat_notes_conv on public.business_chat_notes (conversation_id, created_at);
alter table public.business_chat_notes enable row level security;
revoke all on public.business_chat_notes from anon, authenticated;
grant select on public.business_chat_notes to authenticated;
drop policy if exists business_chat_notes_team on public.business_chat_notes;
create policy business_chat_notes_team on public.business_chat_notes for select to authenticated
  using (public.is_business_chat_staff(conversation_id));

-- An automatic message (greeting or away) is marked, so everyone can tell it wasn't typed by a person.
alter table public.direct_messages add column if not exists auto_kind text;
do $$ begin
  alter table public.direct_messages add constraint direct_messages_auto_kind_check check (auto_kind is null or auto_kind in ('greeting', 'away'));
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Sending: everything from 0068, plus the team rules for business chats.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.direct_messages_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.conversations; other uuid; verdict text; team boolean := false;
        cap10 int := 30; capday int := 300;
begin
  -- Greeting and away messages are written by the trigger below only (members can't set auto_kind: no grant).
  if new.auto_kind is not null then
    if pg_trigger_depth() < 2 then raise exception 'not_found'; end if;
    new.created_at := clock_timestamp(); new.hidden_at := null; new.edited_at := null; new.removed_at := null;
    return new;
  end if;
  if me is null then raise exception 'not_signed_in'; end if;
  select * into c from public.conversations where id = new.conversation_id;
  if c.id is null then raise exception 'not_found'; end if;
  if c.business_id is not null and c.customer_id is not null and me <> c.customer_id then
    -- The business answers. Lock the chat so two people can't both be first to reply.
    select * into c from public.conversations where id = new.conversation_id for update;
    if not public.can_see_business_chat(c.business_id, c.branch_id, c.assigned_to) then raise exception 'not_found'; end if;
    if c.assigned_to is not null and c.assigned_to <> me then raise exception 'assigned_to_other'; end if;
    other := c.customer_id;
    team := true;
    cap10 := 60; capday := 1000;   -- a staff member answers many customers in a day
  elsif me in (c.member_a, c.member_b) then
    other := case when me = c.member_a then c.member_b else c.member_a end;
  else
    raise exception 'not_found';
  end if;
  if not public.member_is_active(me) then raise exception 'not_active_member'; end if;
  if public.member_is_muted(me) then raise exception 'moderator_mute'; end if;
  if public.is_blocked_between(me, other) then raise exception 'blocked'; end if;
  -- A customer who blocked the business's owner has blocked the business.
  if team and public.is_blocked_between(c.member_a, c.member_b) then raise exception 'blocked'; end if;
  if not public.member_is_active(other) then raise exception 'not_available'; end if;
  if (select count(*) from public.direct_messages m where m.sender_id = me and m.created_at > now() - interval '10 minutes') >= cap10
     or (select count(*) from public.direct_messages m where m.sender_id = me and m.created_at > now() - interval '1 day') >= capday then
    raise exception 'message_rate_limit';
  end if;
  new.body := btrim(new.body);
  verdict := public.moderation_text_check(new.body);
  if verdict = 'block' then raise exception 'blocked_words'; end if;
  if new.reply_to is not null and not exists (select 1 from public.direct_messages r where r.id = new.reply_to and r.conversation_id = new.conversation_id) then
    raise exception 'not_found';
  end if;
  if new.attachment_path is not null then
    if split_part(new.attachment_path, '/', 1) <> new.conversation_id::text or split_part(new.attachment_path, '/', 2) <> me::text
       or not exists (select 1 from storage.objects o where o.bucket_id = 'chat-media' and o.name = new.attachment_path and o.owner_id = me::text) then
      raise exception 'attachment_missing';
    end if;
    if exists (select 1 from public.direct_messages m where m.attachment_path = new.attachment_path) then raise exception 'attachment_missing'; end if;
    select (o.metadata ->> 'size')::int into new.attachment_size from storage.objects o where o.bucket_id = 'chat-media' and o.name = new.attachment_path;
  end if;
  -- The first person to reply takes the chat.
  if team and c.assigned_to is null then
    update public.conversations set assigned_to = me, assigned_at = now() where id = c.id;
    insert into public.business_chat_notes (conversation_id, business_id, author_id, kind, body)
      values (c.id, c.business_id, me, 'event', 'took this chat by replying');
  end if;
  new.sender_id := me;
  new.created_at := now();
  new.hidden_at := null;
  new.edited_at := null;
  new.removed_at := null;
  return new;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Greeting, away message and opening hours.
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.business_inbox_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  greeting_on boolean not null default false,
  greeting text check (greeting is null or char_length(greeting) between 1 and 500),
  away_on boolean not null default false,
  away_message text check (away_message is null or char_length(away_message) between 1 and 500),
  -- {"mon":["09:00","18:00"], ..., "sun":null}: opening and closing time per day, Manila time. null = closed all day.
  hours jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.business_inbox_settings enable row level security;
revoke all on public.business_inbox_settings from anon, authenticated;
grant select on public.business_inbox_settings to authenticated;
drop policy if exists business_inbox_settings_team on public.business_inbox_settings;
create policy business_inbox_settings_team on public.business_inbox_settings for select to authenticated
  using (public.business_team_role(business_id) is not null);

-- Is the business open at this moment (Manila time)? No hours set = always open (no away message).
create or replace function public.business_open_now(p_hours jsonb, p_at timestamptz default now()) returns boolean
language plpgsql immutable set search_path = public as $$
declare local timestamp := p_at at time zone 'Asia/Manila'; d text; span jsonb; t time;
begin
  if p_hours is null or p_hours = '{}'::jsonb then return true; end if;
  d := (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from local)::int + 1];
  span := p_hours -> d;
  if span is null or jsonb_typeof(span) <> 'array' or jsonb_array_length(span) <> 2 then return false; end if;
  t := local::time;
  return t >= (span ->> 0)::time and (span ->> 1 = '24:00' or t < (span ->> 1)::time);
exception when others then return true;
end $$;

-- Owner and managers save the greeting, away message and hours. Each day is ["HH:MM","HH:MM"] or null (closed).
create or replace function public.save_business_inbox_settings(p_business uuid, p_greeting_on boolean, p_greeting text,
  p_away_on boolean, p_away text, p_hours jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g text := nullif(btrim(coalesce(p_greeting, '')), ''); a text := nullif(btrim(coalesce(p_away, '')), '');
        clean jsonb := '{}'::jsonb; d text; span jsonb;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if coalesce(public.business_team_role(p_business), '') not in ('owner', 'manager') then raise exception 'not_allowed'; end if;
  if (p_greeting_on and g is null) or (p_away_on and a is null) then raise exception 'empty'; end if;
  if char_length(coalesce(g, '')) > 500 or char_length(coalesce(a, '')) > 500 then raise exception 'too_long'; end if;
  if public.moderation_text_check(coalesce(g, '') || ' ' || coalesce(a, '')) = 'block' then raise exception 'blocked_words'; end if;
  foreach d in array array['mon','tue','wed','thu','fri','sat','sun'] loop
    span := coalesce(p_hours, '{}'::jsonb) -> d;
    if span is not null and jsonb_typeof(span) = 'array' and jsonb_array_length(span) = 2
       and (span ->> 0) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and (span ->> 1) ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
       and (span ->> 0) < (span ->> 1) then
      clean := clean || jsonb_build_object(d, span);
    else
      clean := clean || jsonb_build_object(d, null);
    end if;
  end loop;
  insert into public.business_inbox_settings (business_id, greeting_on, greeting, away_on, away_message, hours, updated_by, updated_at)
    values (p_business, coalesce(p_greeting_on, false), g, coalesce(p_away_on, false), a, clean, me, now())
    on conflict (business_id) do update set greeting_on = excluded.greeting_on, greeting = excluded.greeting, away_on = excluded.away_on,
      away_message = excluded.away_message, hours = excluded.hours, updated_by = me, updated_at = now();
end $$;
revoke all on function public.save_business_inbox_settings(uuid, boolean, text, boolean, text, jsonb) from public, anon;
grant execute on function public.save_business_inbox_settings(uuid, boolean, text, boolean, text, jsonb) to authenticated;

-- Keep the list fresh. In a business chat, a reply from anyone on the team counts as read by "the business" (the
-- owner's side); a customer's message on a chat labelled done labels it new again; and the greeting / away message go
-- out. Automatic messages don't change the list, the unread state or "read".
create or replace function public.direct_messages_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.conversations; s public.business_inbox_settings; v_owner uuid;
begin
  if new.auto_kind is not null then return null; end if;
  update public.conversations set
    last_message_at = new.created_at, last_sender_id = new.sender_id, last_preview = left(new.body, 140),
    a_read_at = case when member_a = new.sender_id
                       or (customer_id is not null and business_id is not null and new.sender_id <> customer_id and member_a <> customer_id)
                     then new.created_at else a_read_at end,
    b_read_at = case when member_b = new.sender_id
                       or (customer_id is not null and business_id is not null and new.sender_id <> customer_id and member_b <> customer_id)
                     then new.created_at else b_read_at end,
    label = case when customer_id is not null and new.sender_id = customer_id and label = 'done' then 'new' else label end,
    label_at = case when customer_id is not null and new.sender_id = customer_id and label = 'done' then now() else label_at end
  where id = new.conversation_id
  returning * into c;
  if c.business_id is null or c.customer_id is null or new.sender_id <> c.customer_id then return null; end if;
  select * into s from public.business_inbox_settings where business_id = c.business_id;
  if s.business_id is null then return null; end if;
  v_owner := case when c.member_a = c.customer_id then c.member_b else c.member_a end;
  if s.greeting_on and s.greeting is not null
     and not exists (select 1 from public.direct_messages m where m.conversation_id = c.id and m.id <> new.id and m.auto_kind is null) then
    insert into public.direct_messages (conversation_id, sender_id, body, auto_kind) values (c.id, v_owner, s.greeting, 'greeting');
  end if;
  if s.away_on and s.away_message is not null and not public.business_open_now(s.hours, new.created_at)
     and not exists (select 1 from public.direct_messages m where m.conversation_id = c.id and m.auto_kind = 'away' and m.created_at > now() - interval '12 hours') then
    insert into public.direct_messages (conversation_id, sender_id, body, auto_kind) values (c.id, v_owner, s.away_message, 'away');
  end if;
  return null;
end $$;

create or replace function public.mark_conversation_read(p_conversation uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.conversations; biz boolean;
begin
  if me is null then return; end if;
  select * into c from public.conversations where id = p_conversation;
  if c.id is null then return; end if;
  -- Staff reading a business chat marks it read for the business.
  biz := c.business_id is not null and c.customer_id is not null and me <> c.customer_id
         and public.can_see_business_chat(c.business_id, c.branch_id, c.assigned_to);
  if not biz and me not in (c.member_a, c.member_b) then return; end if;
  update public.conversations set
    a_read_at = case when (biz and member_a <> customer_id) or (not biz and member_a = me) then now() else a_read_at end,
    b_read_at = case when (biz and member_b <> customer_id) or (not biz and member_b = me) then now() else b_read_at end
  where id = p_conversation;
end $$;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

create or replace function public.add_business_note(p_conversation uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.conversations; b text := btrim(coalesce(p_body, '')); nid uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.is_business_chat_staff(p_conversation) then raise exception 'not_found'; end if;
  select * into c from public.conversations where id = p_conversation;
  if char_length(b) not between 1 and 1000 then raise exception 'empty'; end if;
  if public.moderation_text_check(b) = 'block' then raise exception 'blocked_words'; end if;
  if (select count(*) from public.business_chat_notes n where n.author_id = me and n.created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'message_rate_limit';
  end if;
  insert into public.business_chat_notes (conversation_id, business_id, author_id, kind, body)
    values (c.id, c.business_id, me, 'note', b) returning id into nid;
  return nid;
end $$;
revoke all on function public.add_business_note(uuid, text) from public, anon;
grant execute on function public.add_business_note(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. Assign, take over, hand over, branch, label, follow-up.
-- ---------------------------------------------------------------------------------------------------------------
-- p_to: who answers from now on (null = nobody). Owner and managers: anyone on the team, or nobody. Anyone who can
-- see an unassigned chat may take it; the person handling a chat may give it back or hand it over; an agent may take
-- over someone else's chat only after 15 minutes without a reply or change from them.
create or replace function public.assign_business_chat(p_conversation uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.conversations; r text; quiet boolean; what text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into c from public.conversations where id = p_conversation for update;
  if c.id is null or c.business_id is null or c.customer_id is null
     or me = c.customer_id or not public.can_see_business_chat(c.business_id, c.branch_id, c.assigned_to) then raise exception 'not_found'; end if;
  r := public.business_team_role(c.business_id);
  if p_to is not distinct from c.assigned_to then return; end if;
  if p_to is not null and public.business_role_of(c.business_id, p_to) is null then raise exception 'not_on_team'; end if;
  if r = 'agent' then
    if c.assigned_to is null then
      if p_to is distinct from me then raise exception 'not_allowed'; end if;
    elsif c.assigned_to <> me then
      quiet := greatest(c.assigned_at, (select max(m.created_at) from public.direct_messages m
                                         where m.conversation_id = c.id and m.sender_id = c.assigned_to)) < now() - interval '15 minutes';
      if p_to is distinct from me or not coalesce(quiet, true) then raise exception 'assigned_to_other'; end if;
    end if;
  end if;
  update public.conversations set assigned_to = p_to, assigned_at = now() where id = c.id;
  what := case
    when p_to is null then 'unassigned this chat'
    when c.assigned_to is null and p_to = me then 'took this chat'
    when c.assigned_to is not null and p_to = me then 'took over this chat'
    else 'handed this chat over' end;
  insert into public.business_chat_notes (conversation_id, business_id, author_id, kind, body)
    values (c.id, c.business_id, me, 'event', what || coalesce(':' || p_to::text, ''));
end $$;
revoke all on function public.assign_business_chat(uuid, uuid) from public, anon;
grant execute on function public.assign_business_chat(uuid, uuid) to authenticated;

-- Owner and managers route a chat to a branch (or none): the branch's agents then see it.
create or replace function public.route_business_chat(p_conversation uuid, p_branch uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.conversations; bname text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into c from public.conversations where id = p_conversation for update;
  if c.id is null or c.business_id is null or c.customer_id is null then raise exception 'not_found'; end if;
  if coalesce(public.business_team_role(c.business_id), '') not in ('owner', 'manager') then raise exception 'not_allowed'; end if;
  if p_branch is not null then
    select name into bname from public.business_branches where id = p_branch and business_id = c.business_id;
    if bname is null then raise exception 'not_found'; end if;
  end if;
  if p_branch is not distinct from c.branch_id then return; end if;
  update public.conversations set branch_id = p_branch where id = c.id;
  insert into public.business_chat_notes (conversation_id, business_id, author_id, kind, body)
    values (c.id, c.business_id, me, 'event', case when bname is null then 'removed the branch' else 'sent this chat to the ' || bname || ' branch' end);
end $$;
revoke all on function public.route_business_chat(uuid, uuid) from public, anon;
grant execute on function public.route_business_chat(uuid, uuid) to authenticated;

create or replace function public.set_business_chat_label(p_conversation uuid, p_label text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.conversations;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_label not in ('new', 'quoted', 'paid', 'done') then raise exception 'not_found'; end if;
  if not public.is_business_chat_staff(p_conversation) then raise exception 'not_found'; end if;
  select * into c from public.conversations where id = p_conversation for update;
  if c.label is not distinct from p_label then return; end if;
  update public.conversations set label = p_label, label_at = now() where id = c.id;
  insert into public.business_chat_notes (conversation_id, business_id, author_id, kind, body)
    values (c.id, c.business_id, me, 'event', 'labelled this chat ' || p_label);
end $$;
revoke all on function public.set_business_chat_label(uuid, text) from public, anon;
grant execute on function public.set_business_chat_label(uuid, text) to authenticated;

-- A follow-up reminder: when to look at this chat again, and why. p_at null clears it.
create or replace function public.set_business_chat_follow_up(p_conversation uuid, p_at timestamptz, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.conversations; n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.is_business_chat_staff(p_conversation) then raise exception 'not_found'; end if;
  if p_at is not null and (p_at < now() - interval '1 day' or p_at > now() + interval '366 days') then raise exception 'bad_date'; end if;
  if char_length(coalesce(n, '')) > 140 then raise exception 'too_long'; end if;
  select * into c from public.conversations where id = p_conversation for update;
  update public.conversations set follow_up_at = p_at, follow_up_note = case when p_at is null then null else n end,
         follow_up_by = case when p_at is null then null else me end where id = c.id;
  insert into public.business_chat_notes (conversation_id, business_id, author_id, kind, body)
    values (c.id, c.business_id, me, 'event', case when p_at is null then 'cleared the follow-up'
      else 'set a follow-up for ' || to_char(p_at at time zone 'Asia/Manila', 'Mon DD, HH12:MI AM') || coalesce(' (' || n || ')', '') end);
end $$;
revoke all on function public.set_business_chat_follow_up(uuid, timestamptz, text) from public, anon;
grant execute on function public.set_business_chat_follow_up(uuid, timestamptz, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 7. Quick replies.
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.business_saved_replies (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  shortcut text check (shortcut is null or shortcut ~ '^/[a-z0-9-]{1,20}$'),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists business_saved_replies_business on public.business_saved_replies (business_id, title);
create unique index if not exists business_saved_replies_shortcut on public.business_saved_replies (business_id, shortcut) where shortcut is not null;
alter table public.business_saved_replies enable row level security;
revoke all on public.business_saved_replies from anon, authenticated;
grant select on public.business_saved_replies to authenticated;
drop policy if exists business_saved_replies_team on public.business_saved_replies;
create policy business_saved_replies_team on public.business_saved_replies for select to authenticated
  using (public.business_team_role(business_id) is not null);

-- Add (p_id null) or change a quick reply. Owner and managers. At most 50 a business; each shortcut once.
create or replace function public.save_business_reply(p_business uuid, p_id uuid, p_title text, p_body text, p_shortcut text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t text := btrim(coalesce(p_title, '')); b text := btrim(coalesce(p_body, ''));
        sc text := nullif(lower(btrim(coalesce(p_shortcut, ''))), ''); rid uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if coalesce(public.business_team_role(p_business), '') not in ('owner', 'manager') then raise exception 'not_allowed'; end if;
  if char_length(t) not between 1 and 60 or char_length(b) not between 1 and 2000 then raise exception 'empty'; end if;
  if sc is not null and left(sc, 1) <> '/' then sc := '/' || sc; end if;
  if sc is not null and sc !~ '^/[a-z0-9-]{1,20}$' then raise exception 'bad_shortcut'; end if;
  if sc is not null and exists (select 1 from public.business_saved_replies r where r.business_id = p_business and r.shortcut = sc and r.id is distinct from p_id) then
    raise exception 'shortcut_taken';
  end if;
  if public.moderation_text_check(t || ' ' || b) = 'block' then raise exception 'blocked_words'; end if;
  if p_id is null then
    if (select count(*) from public.business_saved_replies where business_id = p_business) >= 50 then raise exception 'too_many_replies'; end if;
    insert into public.business_saved_replies (business_id, title, shortcut, body, created_by) values (p_business, t, sc, b, me) returning id into rid;
  else
    update public.business_saved_replies set title = t, shortcut = sc, body = b, updated_at = now()
     where id = p_id and business_id = p_business returning id into rid;
    if rid is null then raise exception 'not_found'; end if;
  end if;
  return rid;
end $$;
revoke all on function public.save_business_reply(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.save_business_reply(uuid, uuid, text, text, text) to authenticated;

create or replace function public.delete_business_reply(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); biz uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select business_id into biz from public.business_saved_replies where id = p_id;
  if biz is null or coalesce(public.business_team_role(biz), '') not in ('owner', 'manager') then raise exception 'not_found'; end if;
  delete from public.business_saved_replies where id = p_id;
end $$;
revoke all on function public.delete_business_reply(uuid) from public, anon;
grant execute on function public.delete_business_reply(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 8. Quote and order cards, from the real FLAME PH records only.
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.chat_record_cards (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  source text not null default 'flameph' check (source in ('flameph', 'marketplaceph', 'negosyodepot', 'managerspizza')),
  kind text not null check (kind in ('quote', 'order', 'payment')),
  record_id uuid not null,
  amount numeric(14, 2),
  currency text not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  reference text not null check (char_length(reference) between 1 and 40),
  status text not null check (char_length(status) between 1 and 30),
  title text check (title is null or char_length(title) <= 120),
  url text not null check (url like '/%' and char_length(url) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (conversation_id, source, kind, record_id)
);
alter table public.chat_record_cards enable row level security;
revoke all on public.chat_record_cards from anon, authenticated;
grant select on public.chat_record_cards to authenticated;   -- no insert, update or delete for anyone signed in
drop policy if exists chat_record_cards_read on public.chat_record_cards;
create policy chat_record_cards_read on public.chat_record_cards for select to authenticated
  using (public.is_conversation_member(conversation_id));

-- The business chat between a customer and a business owner (the newest one, if the owner has several businesses).
create or replace function public.business_chat_between(p_owner uuid, p_customer uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from public.conversations c join public.businesses b on b.id = c.business_id
   where b.owner_id = p_owner and c.customer_id = p_customer
   order by c.last_message_at desc nulls last limit 1;
$$;
revoke all on function public.business_chat_between(uuid, uuid) from public, anon, authenticated;

-- A quote a business owner sends to a member: shown (and kept in step) in their business chat.
create or replace function public.chat_card_from_quote() returns trigger
language plpgsql security definer set search_path = public as $$
declare req public.service_requests; conv uuid;
begin
  select * into req from public.service_requests where id = new.request_id;
  if req.id is null then return null; end if;
  conv := public.business_chat_between(new.provider_id, req.requester_id);
  if conv is null then return null; end if;
  insert into public.chat_record_cards (conversation_id, source, kind, record_id, amount, currency, reference, status, title, url)
    values (conv, 'flameph', 'quote', new.id, new.amount, 'PHP', 'Q-' || upper(left(new.id::text, 8)), new.status, left(req.title, 120), '/requests/' || req.id)
    on conflict (conversation_id, source, kind, record_id) do update
      set amount = excluded.amount, status = excluded.status, title = excluded.title, updated_at = now();
  return null;
end $$;
revoke all on function public.chat_card_from_quote() from public, anon, authenticated;
drop trigger if exists chat_card_from_quote on public.service_quotes;
create trigger chat_card_from_quote after insert or update of amount, status on public.service_quotes
  for each row execute function public.chat_card_from_quote();

-- A record of a deal (order) between the two: the same.
create or replace function public.chat_card_from_record() returns trigger
language plpgsql security definer set search_path = public as $$
declare conv uuid;
begin
  conv := coalesce(public.business_chat_between(new.provider_id, new.requester_id), public.business_chat_between(new.requester_id, new.provider_id));
  if conv is null then return null; end if;
  insert into public.chat_record_cards (conversation_id, source, kind, record_id, amount, currency, reference, status, title, url)
    values (conv, 'flameph', 'order', new.id, new.amount, 'PHP', 'R-' || upper(left(new.id::text, 8)), new.status, left(new.description, 120), '/records/' || new.id)
    on conflict (conversation_id, source, kind, record_id) do update
      set amount = excluded.amount, status = excluded.status, title = excluded.title, updated_at = now();
  return null;
end $$;
revoke all on function public.chat_card_from_record() from public, anon, authenticated;
drop trigger if exists chat_card_from_record on public.transaction_records;
create trigger chat_card_from_record after insert or update of amount, status on public.transaction_records
  for each row execute function public.chat_card_from_record();

-- ---------------------------------------------------------------------------------------------------------------
-- 9. Managing the team and branches.
-- ---------------------------------------------------------------------------------------------------------------
-- Invite a member. The owner invites managers and agents; managers invite agents. Up to 25 people a business.
create or replace function public.invite_business_team_member(p_business uuid, p_user uuid, p_role text default 'agent', p_branch uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r text; v_owner uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  r := public.business_team_role(p_business);
  if r is null or r = 'agent' then raise exception 'not_allowed'; end if;
  if p_role not in ('manager', 'agent') or (p_role = 'manager' and r <> 'owner') then raise exception 'not_allowed'; end if;
  if p_branch is not null and not exists (select 1 from public.business_branches where id = p_branch and business_id = p_business) then raise exception 'not_found'; end if;
  select b.owner_id into v_owner from public.businesses b where b.id = p_business;
  if p_user is null or p_user = v_owner or p_user = me then raise exception 'not_found'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_user and p.status = 'active') then raise exception 'not_found'; end if;
  if public.is_blocked_between(me, p_user) or public.is_blocked_between(v_owner, p_user) then raise exception 'blocked'; end if;
  if exists (select 1 from public.business_team_members t where t.business_id = p_business and t.user_id = p_user) then raise exception 'already_on_team'; end if;
  if (select count(*) from public.business_team_members t where t.business_id = p_business) >= 25 then raise exception 'team_full'; end if;
  insert into public.business_team_members (business_id, user_id, role, status, branch_id, invited_by) values (p_business, p_user, p_role, 'invited', p_branch, me);
end $$;
revoke all on function public.invite_business_team_member(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.invite_business_team_member(uuid, uuid, text, uuid) to authenticated;

-- The invited person says yes (they join) or no (the invitation is removed).
create or replace function public.answer_business_team_invite(p_business uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.business_team_members where business_id = p_business and user_id = me and status = 'invited') then raise exception 'not_found'; end if;
  if p_accept then
    update public.business_team_members set status = 'active', joined_at = now() where business_id = p_business and user_id = me;
  else
    delete from public.business_team_members where business_id = p_business and user_id = me;
  end if;
end $$;
revoke all on function public.answer_business_team_invite(uuid, boolean) from public, anon;
grant execute on function public.answer_business_team_invite(uuid, boolean) to authenticated;

-- Remove someone (or leave). The owner removes anyone; managers remove agents; anyone may leave. Their chats go back
-- to unassigned at once, and the team sees who left. Access ends at once (row level security).
create or replace function public.remove_business_team_member(p_business uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r text; their text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select role into their from public.business_team_members where business_id = p_business and user_id = p_user;
  if their is null then raise exception 'not_found'; end if;
  if p_user <> me then
    r := public.business_team_role(p_business);
    if r is null or r = 'agent' or (r = 'manager' and their = 'manager') then raise exception 'not_allowed'; end if;
  end if;
  delete from public.business_team_members where business_id = p_business and user_id = p_user;
  insert into public.business_chat_notes (conversation_id, business_id, author_id, kind, body)
    select c.id, c.business_id, me, 'event', 'unassigned this chat (left the team):' || p_user::text
      from public.conversations c where c.business_id = p_business and c.assigned_to = p_user;
  update public.conversations set assigned_to = null, assigned_at = now() where business_id = p_business and assigned_to = p_user;
end $$;
revoke all on function public.remove_business_team_member(uuid, uuid) from public, anon;
grant execute on function public.remove_business_team_member(uuid, uuid) to authenticated;

-- Owner: make someone a manager or an agent.
create or replace function public.set_business_team_role(p_business uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if public.business_team_role(p_business) is distinct from 'owner' or p_role not in ('manager', 'agent') then raise exception 'not_allowed'; end if;
  update public.business_team_members set role = p_role where business_id = p_business and user_id = p_user;
  if not found then raise exception 'not_found'; end if;
end $$;
revoke all on function public.set_business_team_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_business_team_role(uuid, uuid, text) to authenticated;

-- Owner and managers: put an agent in a branch (or none).
create or replace function public.set_business_team_branch(p_business uuid, p_user uuid, p_branch uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r text := public.business_team_role(p_business); their text;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if coalesce(r, '') not in ('owner', 'manager') then raise exception 'not_allowed'; end if;
  select role into their from public.business_team_members where business_id = p_business and user_id = p_user;
  if their is null then raise exception 'not_found'; end if;
  if r = 'manager' and their = 'manager' and p_user <> auth.uid() then raise exception 'not_allowed'; end if;
  if p_branch is not null and not exists (select 1 from public.business_branches where id = p_branch and business_id = p_business) then raise exception 'not_found'; end if;
  update public.business_team_members set branch_id = p_branch where business_id = p_business and user_id = p_user;
end $$;
revoke all on function public.set_business_team_branch(uuid, uuid, uuid) from public, anon;
grant execute on function public.set_business_team_branch(uuid, uuid, uuid) to authenticated;

-- Owner and managers add a branch, or rename one. Up to 30 a business.
create or replace function public.save_business_branch(p_business uuid, p_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, '')); bid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if coalesce(public.business_team_role(p_business), '') not in ('owner', 'manager') then raise exception 'not_allowed'; end if;
  if char_length(n) not between 1 and 60 then raise exception 'empty'; end if;
  if exists (select 1 from public.business_branches where business_id = p_business and lower(name) = lower(n) and id is distinct from p_id) then raise exception 'branch_taken'; end if;
  if p_id is null then
    if (select count(*) from public.business_branches where business_id = p_business) >= 30 then raise exception 'too_many_branches'; end if;
    insert into public.business_branches (business_id, name) values (p_business, n) returning id into bid;
  else
    update public.business_branches set name = n where id = p_id and business_id = p_business returning id into bid;
    if bid is null then raise exception 'not_found'; end if;
  end if;
  return bid;
end $$;
revoke all on function public.save_business_branch(uuid, uuid, text) from public, anon;
grant execute on function public.save_business_branch(uuid, uuid, text) to authenticated;

-- The businesses the signed-in member answers for (or is invited to), with counts of the chats THEY can see.
create or replace function public.my_team_inboxes()
returns table (business_id uuid, name text, slug text, my_role text, my_status text,
               open_chats int, unassigned int, mine int, unread int, follow_ups int)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id),
  biz as (
    select b.id, b.name, b.slug, 'owner'::text as my_role, 'active'::text as my_status from public.businesses b, me where b.owner_id = me.id
    union all
    select b.id, b.name, b.slug, t.role, t.status from public.business_team_members t join public.businesses b on b.id = t.business_id, me
     where t.user_id = me.id
  )
  select biz.id, biz.name, case when biz.my_status = 'active' then biz.slug end, biz.my_role, biz.my_status,
    coalesce(x.open_chats, 0), coalesce(x.unassigned, 0), coalesce(x.mine, 0), coalesce(x.unread, 0), coalesce(x.follow_ups, 0)
  from biz
  left join lateral (
    select count(*) filter (where c.label is distinct from 'done')::int as open_chats,
           count(*) filter (where c.label is distinct from 'done' and c.assigned_to is null)::int as unassigned,
           count(*) filter (where c.label is distinct from 'done' and c.assigned_to = (select id from me))::int as mine,
           count(*) filter (where c.last_sender_id = c.customer_id
                              and c.last_message_at > coalesce(case when c.member_a = c.customer_id then c.b_read_at else c.a_read_at end, '-infinity'::timestamptz))::int as unread,
           count(*) filter (where c.follow_up_at is not null and c.follow_up_at <= now() + interval '1 day')::int as follow_ups
      from public.conversations c
     where biz.my_status = 'active' and c.business_id = biz.id and c.customer_id is not null and c.last_message_at is not null
       and public.can_see_business_chat(c.business_id, c.branch_id, c.assigned_to)
  ) x on true
  order by biz.my_status desc, biz.name;
$$;
revoke all on function public.my_team_inboxes() from public, anon;
grant execute on function public.my_team_inboxes() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 10. A small report for the owner and managers.
-- ---------------------------------------------------------------------------------------------------------------
-- In the last p_days days: chats where a customer wrote, how many of those got a reply from a person on the team
-- (automatic messages don't count), and the average minutes from a customer's message to the team's next reply.
create or replace function public.business_inbox_report(p_business uuid, p_days int default 30)
returns table (chats int, answered int, avg_reply_minutes numeric, replies int)
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90));
begin
  if coalesce(public.business_team_role(p_business), '') not in ('owner', 'manager') then raise exception 'not_allowed'; end if;
  return query
  with c as (
    select cv.id, cv.customer_id from public.conversations cv where cv.business_id = p_business and cv.customer_id is not null
  ), m as (
    select dm.conversation_id, dm.sender_id, dm.created_at, c.customer_id,
           lag(dm.sender_id) over (partition by dm.conversation_id order by dm.created_at) as prev_sender
      from public.direct_messages dm join c on c.id = dm.conversation_id
     where dm.created_at > since and dm.auto_kind is null
  ), asks as (   -- the first customer message of each run
    select * from m where m.sender_id = m.customer_id and m.prev_sender is distinct from m.customer_id
  ), waits as (
    select a.conversation_id,
           (select min(r.created_at) from m r where r.conversation_id = a.conversation_id and r.sender_id <> r.customer_id and r.created_at > a.created_at) - a.created_at as wait
      from asks a
  )
  select (select count(distinct m1.conversation_id) from m m1 where m1.sender_id = m1.customer_id)::int,
         (select count(distinct m2.conversation_id) from m m2 where m2.sender_id <> m2.customer_id
            and exists (select 1 from m x where x.conversation_id = m2.conversation_id and x.sender_id = x.customer_id))::int,
         round((select avg(extract(epoch from w.wait) / 60) from waits w where w.wait is not null)::numeric, 1),
         (select count(*) from waits w where w.wait is not null)::int;
end $$;
revoke all on function public.business_inbox_report(uuid, int) from public, anon;
grant execute on function public.business_inbox_report(uuid, int) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 11. The team's private live channel "bizteam:<chat id>": "Ana is writing a reply", "notes changed".
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.can_use_team_channel(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and p_topic ~ '^bizteam:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and public.is_business_chat_staff(substring(p_topic from 9)::uuid);
$$;
revoke all on function public.can_use_team_channel(text) from public, anon;
grant execute on function public.can_use_team_channel(text) to authenticated;
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists flameph_team_listen on realtime.messages';
    execute $p$create policy flameph_team_listen on realtime.messages for select to authenticated
      using (realtime.topic() like 'bizteam:%' and public.can_use_team_channel(realtime.topic()))$p$;
    execute 'drop policy if exists flameph_team_send on realtime.messages';
    execute $p$create policy flameph_team_send on realtime.messages for insert to authenticated
      with check (realtime.topic() like 'bizteam:%' and public.can_use_team_channel(realtime.topic()))$p$;
  end if;
end $$;

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select count(*) from pg_constraint where conname = 'conversations_pair';                                         -- 0
--   b. select indexdef like '%WHERE (customer_id IS NULL)%' from pg_indexes where indexname = 'conversations_pair_personal'; -- true
--   c. select count(*) from public.conversations where customer_id is not null;                                         -- 0 (no business chats yet)
--   d. select bool_and(relrowsecurity) from pg_class where oid in ('public.business_team_members'::regclass, 'public.business_branches'::regclass,
--        'public.business_chat_notes'::regclass, 'public.business_saved_replies'::regclass, 'public.business_inbox_settings'::regclass,
--        'public.chat_record_cards'::regclass);                                                                          -- true
--   e. select has_table_privilege('anon', 'public.business_chat_notes', 'select');                                     -- false
--   f. select has_table_privilege('authenticated', 'public.chat_record_cards', 'insert');                              -- false
--   g. select has_function_privilege('anon', 'public.my_team_inboxes()', 'execute');                                   -- false
--   h. select count(*) from pg_policies where schemaname = 'realtime' and policyname like 'flameph_team_%';              -- 2
--   i. select count(*) from (select member_a, member_b from public.conversations where customer_id is null
--        group by 1, 2 having count(*) > 1) d;                                                                           -- 0
--   j. select has_column_privilege('authenticated', 'public.direct_messages', 'auto_kind', 'insert');                  -- false
