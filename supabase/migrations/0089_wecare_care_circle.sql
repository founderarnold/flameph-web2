-- 0089: FLAME PH WeCare care circles are connected by themselves (owner, 2 Jan 2027: "make it automatic ... no need to
-- accept message or request ... automatic friend between the watch user, relatives and doctors once they were added").
--
-- WeCare's server says, in a signed call, which two members are in the same care circle. Both must have signed in to
-- WeCare with FLAME PH and used a join code there. For those two members only:
--   1. their chat exists and both sides count as having accepted it, so nothing waits in Requests and calls work;
--   2. they become friends.
-- This is done ONCE per pair (care_links remembers it). Unfriending later is respected and is never undone. A block
-- either way always wins: nobody who is blocked is connected.
-- Every other member keeps today's rules: no existing function that decides who may chat, call or be friends is changed,
-- except that start_linked_chat also finds WeCare pairs here. No message, call or member row is changed or deleted.
--   3. care_unread: how many messages each care circle chat has waiting, for WeCare's "New message" button. Numbers only.
--   4. take_care_call: a tap on Call in WeCare rings straight away, once, and only for the person who tapped.
--   5. Two old "WeCare chat" lines in members' inboxes are hidden (not deleted): the chat itself is in the list already.
-- Undo: supabase/rollback/0089_wecare_care_circle_undo.sql. Tests (local copy only): supabase/tests/0089-database-tests.sql
begin;

create table if not exists public.care_links (
  member_a uuid not null references auth.users(id) on delete cascade,   -- the smaller of the two ids
  member_b uuid not null references auth.users(id) on delete cascade,
  ref text not null unique check (ref ~ '^care-[0-9a-f]{40}$'),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  connected_at timestamptz not null default now(),
  call_by uuid, call_at timestamptz,                                     -- who just tapped Call in WeCare, used up by take_care_call
  primary key (member_a, member_b),
  check (member_a < member_b)
);
create index if not exists care_links_b on public.care_links (member_b);
create index if not exists care_links_conversation on public.care_links (conversation_id);
-- Only the server reads and writes it: being in a care circle is private.
alter table public.care_links enable row level security;
revoke all on public.care_links from public, anon, authenticated;
grant select on public.care_links to service_role;

create or replace function public.connect_care_pair(p_one uuid, p_two uuid, p_ref text, p_call boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare a uuid := least(p_one, p_two); b uuid := greatest(p_one, p_two); cid uuid; made int;
begin
  if a is null or b is null or a = b or coalesce(p_ref, '') !~ '^care-[0-9a-f]{40}$' then return 'invalid'; end if;
  if public.is_blocked_between(a, b) then return 'blocked'; end if;
  if (select count(*) from public.profiles p where p.id in (a, b) and p.status = 'active') < 2 then return 'not_active'; end if;
  if exists (select 1 from public.care_links l where l.member_a = a and l.member_b = b) then
    update public.care_links l set call_by = case when p_call then p_one else call_by end, call_at = case when p_call then now() else call_at end
     where l.member_a = a and l.member_b = b and l.ref = p_ref;
    return case when found then 'unchanged' else 'invalid' end;
  end if;
  if exists (select 1 from public.care_links l where l.ref = p_ref) then return 'invalid'; end if;

  insert into public.conversations (member_a, member_b, started_by) values (a, b, p_one)
    on conflict (member_a, member_b) where customer_id is null do nothing;
  select id into cid from public.conversations where member_a = a and member_b = b and customer_id is null;
  insert into public.care_links (member_a, member_b, ref, conversation_id, call_by, call_at)
    values (a, b, p_ref, cid, case when p_call then p_one end, case when p_call then now() end) on conflict do nothing;
  get diagnostics made = row_count;
  if made = 0 then return 'unchanged'; end if;                      -- the same call arrived twice at the same moment

  insert into public.conversation_settings (conversation_id, user_id, accepted_at) values (cid, a, now()), (cid, b, now())
    on conflict (conversation_id, user_id) do update set accepted_at = coalesce(public.conversation_settings.accepted_at, now());
  if not exists (select 1 from public.friendships f where least(f.requester_id, f.addressee_id) = a and greatest(f.requester_id, f.addressee_id) = b) then
    insert into public.friendships (requester_id, addressee_id) values (p_one, p_two);
  end if;
  update public.friendships f set status = 'accepted'
   where least(f.requester_id, f.addressee_id) = a and greatest(f.requester_id, f.addressee_id) = b and f.status = 'pending';
  return 'connected';
end $$;
revoke all on function public.connect_care_pair(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.connect_care_pair(uuid, uuid, text, boolean) to service_role;

-- "Did I tap Call in WeCare for this chat just now?" Yes only once, only for the person who tapped, and for two minutes.
-- So a tap on Call in WeCare can ring straight away, and no link that someone else sends can ever start a call.
create or replace function public.take_care_call(p_conversation uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.care_links set call_by = null, call_at = null
   where conversation_id = p_conversation and call_by = auth.uid() and call_at > now() - interval '2 minutes';
  return found;
end $$;
revoke all on function public.take_care_call(uuid) from public, anon;
grant execute on function public.take_care_call(uuid) to authenticated;

-- Messages waiting for one member in their care circle chats. Same rules as unread_direct_messages().
create or replace function public.care_unread(p_user uuid) returns table (ref text, unread int)
language sql stable security definer set search_path = public as $$
  select l.ref, count(m.id)::int
  from public.care_links l
  join public.conversations c on c.id = l.conversation_id
  join public.direct_messages m on m.conversation_id = c.id
  where p_user in (l.member_a, l.member_b)
    and m.sender_id <> p_user and m.hidden_at is null
    and m.created_at > coalesce(case when c.member_a = p_user then c.a_read_at else c.b_read_at end, '-infinity'::timestamptz)
    and not public.is_blocked_between(c.member_a, c.member_b)
  group by l.ref;
$$;
revoke all on function public.care_unread(uuid) from public, anon, authenticated;
grant execute on function public.care_unread(uuid) to service_role;

-- As in 0088, and a WeCare pair is looked up in care_links first.
create or replace function public.start_linked_chat(p_source text, p_ref text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); others uuid[]; care public.care_links;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_source is null or p_ref is null or p_source not in ('marketplaceph', 'managerspizza', 'negosyodepot', 'wecare')
     or p_ref !~ '^[A-Za-z0-9:_-]{8,100}$' then raise exception 'not_in_chat'; end if;
  if p_source = 'wecare' then
    select * into care from public.care_links l where l.ref = p_ref and me in (l.member_a, l.member_b);
    if found then
      if public.is_blocked_between(care.member_a, care.member_b) then raise exception 'blocked'; end if;
      return care.conversation_id;
    end if;
  end if;
  if not exists (select 1 from public.linked_threads t where t.user_id = me and t.source = p_source and t.ref = p_ref) then
    raise exception 'not_in_chat';
  end if;
  select array_agg(distinct t.user_id) into others from public.linked_threads t
   where t.source = p_source and t.ref = p_ref and t.user_id <> me;
  if others is null or cardinality(others) <> 1 then raise exception 'no_partner'; end if;
  return public.start_conversation(others[1]);
end $$;
revoke all on function public.start_linked_chat(text, text) from public, anon;
grant execute on function public.start_linked_chat(text, text) to authenticated;

update public.linked_threads set hidden_at = now() where source = 'wecare' and hidden_at is null;
commit;
