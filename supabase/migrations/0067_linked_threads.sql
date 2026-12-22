-- 0067: One inbox for all four sites (FLAME PH Chat, Phase 2; owner asked "ready for next phase?" 22 Dec 2026).
--
-- Why: a member's chats are spread over four sites (FLAME PH messages, MarketplacePH shop and job chats, Manager's Pizza
-- order chats, NegosyoDepot inquiries, RFQs and deal rooms). They should see all of them in one list at
-- flameph.org/messages, with one unread number.
--
-- How: each site's server sends a signed call to /api/ecosystem/chat-threads whenever a chat changes (a new message, or
-- the member read it). FLAME PH keeps one short row per member and chat: which site, the site's own id for the chat,
-- a title, the other side's name, where to open it, when it last changed and how many messages are unread.
-- No message text is ever sent or stored here. Tapping the row opens the chat on its own site.
--
-- Additive only. No row is deleted and no existing value is changed.
--   1. linked_threads: one row per member, site and chat. Members read their own rows only; only the server writes.
--      Members may hide a row from their list (it comes back when a new message arrives).
--   2. unread_linked_threads(): the member's unread total across the other sites (for the FLAME PH top bar), and
--      unread_chats_for(member): the total everywhere, server only, for the other sites' top bars.
--   3. linked_threads joins the supabase_realtime publication, so the list updates the moment a site reports a change.
--   4. ecosystem_access_log: purpose 'chat_thread' is allowed, so every call (and every refusal) is logged.
--   5. settings 'ecosystem': a "chats" switch, ON unless the row already says otherwise (Admin can turn it off).
--   6. Tidy-up from 0066: Supabase gives new functions to signed-out visitors (anon) by default; the typing check is
--      for signed-in members only.
--
-- Undo: supabase/rollback/0067_linked_threads_undo.sql. Tests (local copy only): supabase/tests/0067-database-tests.sql.

begin;

-- 1. Chats on the other sites.
create table if not exists public.linked_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('marketplaceph', 'managerspizza', 'negosyodepot')),
  ref text not null check (ref ~ '^[A-Za-z0-9:_-]{8,100}$'),
  kind text not null check (kind ~ '^[a-z_]{3,30}$'),
  title text not null check (char_length(title) between 1 and 100),
  other_name text check (other_name is null or char_length(other_name) <= 80),
  path text not null check (char_length(path) between 1 and 120 and path like '/%' and path not like '//%'),
  is_business boolean not null default false,
  unread int not null default 0 check (unread between 0 and 999),
  last_at timestamptz not null,
  hidden_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, source, ref)
);
create index if not exists linked_threads_user_last on public.linked_threads (user_id, last_at desc);

alter table public.linked_threads enable row level security;
drop policy if exists linked_threads_read_own on public.linked_threads;
create policy linked_threads_read_own on public.linked_threads for select to authenticated using (user_id = auth.uid());
drop policy if exists linked_threads_hide_own on public.linked_threads;
create policy linked_threads_hide_own on public.linked_threads for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.linked_threads from anon, authenticated;
grant select on public.linked_threads to authenticated;
grant update (hidden_at) on public.linked_threads to authenticated;

-- 2. Unread total on the other sites (hidden rows don't count).
create or replace function public.unread_linked_threads() returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(unread), 0)::int from public.linked_threads where user_id = auth.uid() and hidden_at is null;
$$;
revoke all on function public.unread_linked_threads() from public, anon;
grant execute on function public.unread_linked_threads() to authenticated;

-- 2b. One member's unread total everywhere (FLAME PH messages + the other sites), for the other sites' top bars.
--     Server only (service role), through the signed /api/ecosystem/chat-unread call. Same rules as 0021's
--     unread_direct_messages(): hidden messages and blocked members don't count.
create or replace function public.unread_chats_for(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select (
    select count(*)::int
    from public.conversations c
    join public.direct_messages m on m.conversation_id = c.id
    where p_user in (c.member_a, c.member_b)
      and m.sender_id <> p_user
      and m.hidden_at is null
      and m.created_at > coalesce(case when c.member_a = p_user then c.a_read_at else c.b_read_at end, '-infinity'::timestamptz)
      and not public.is_blocked_between(c.member_a, c.member_b)
  ) + (
    select coalesce(sum(unread), 0)::int from public.linked_threads where user_id = p_user and hidden_at is null
  );
$$;
revoke all on function public.unread_chats_for(uuid) from public, anon, authenticated;
grant execute on function public.unread_chats_for(uuid) to service_role;

-- 3. Live list. Skipped quietly on a database without Realtime (a local test copy).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'linked_threads') then
    alter publication supabase_realtime add table public.linked_threads;
  end if;
end $$;

-- 4. Audit log purpose (the list from 0063 plus 'chat_thread').
alter table public.ecosystem_access_log drop constraint if exists ecosystem_access_log_purpose_check;
alter table public.ecosystem_access_log add constraint ecosystem_access_log_purpose_check
  check (purpose in ('sign_in', 'sign_in_to_hub', 'badge_check', 'session_check', 'logout_notice', 'consent_off_notice',
                     'switch_change', 'business_share', 'site_alert', 'point_event', 'points_check', 'share_offers', 'share_sale',
                     'chat_thread'));

-- 5. Off switch, ON by default. An existing "chats" value is kept.
update public.settings set value = jsonb_build_object('chats', true) || coalesce(value, '{}'::jsonb)
where key = 'ecosystem' and not (coalesce(value, '{}'::jsonb) ? 'chats');

-- 6. Typing check: signed-in members only.
do $$ begin
  if to_regprocedure('public.can_use_conversation_channel(text)') is not null then
    revoke execute on function public.can_use_conversation_channel(text) from anon;
  end if;
end $$;

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.linked_threads'::regclass;                           -- true
--   b. select count(*) from pg_policies where schemaname = 'public' and tablename = 'linked_threads';                 -- 2
--   c. select has_table_privilege('anon', 'public.linked_threads', 'select');                                         -- false
--   d. select has_table_privilege('authenticated', 'public.linked_threads', 'insert');                                -- false
--   e. select has_function_privilege('anon', 'public.unread_linked_threads()', 'execute');                             -- false
--   f. select pg_get_constraintdef(oid) like '%chat_thread%' from pg_constraint where conname = 'ecosystem_access_log_purpose_check'; -- true
--   g. select value ->> 'chats' from public.settings where key = 'ecosystem';                                         -- true
--   h2. select has_function_privilege('authenticated', 'public.unread_chats_for(uuid)', 'execute');                 -- false
--   h. select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'linked_threads'; -- 1
