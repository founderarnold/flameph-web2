-- 0066: Instant messages (FLAME PH Chat, Phase 1; owner said yes 23 Dec 2026).
--
-- Why: a new message took up to 15 seconds to show (the page checked again every 15 seconds) and sending reloaded the
-- whole page. This lets the Messages screen get new messages the moment they are saved, and makes Send safe to tap
-- twice or retry on a weak signal. It also lets members keep message text out of phone alerts and emails.
--
-- Additive only:
--   1. direct_messages.client_id: a random id the phone makes for each message. Sending the same id again (a double
--      tap, a retry after the signal dropped) never makes a second message. Members may now insert this column too.
--   2. direct_messages and conversations join the supabase_realtime publication. Realtime follows row level security,
--      so a member only ever receives rows of their own conversations (0021 policies, unchanged).
--   3. "X is typing..." uses a private Realtime channel named conversation:<id>. Only the two members of that
--      conversation may join it (policies on realtime.messages). Nothing about typing is saved.
--   4. notification_prefs.messages_preview: show the message text in phone alerts and emails. Off by default, so a
--      lock screen or a shared inbox shows "New message from <name>" and not what was written.
--
-- Undo: supabase/rollback/0066_messages_live_undo.sql. Tests (local copy only): supabase/tests/0066-database-tests.sql.

-- 1. One message per client id, per sender.
alter table public.direct_messages add column if not exists client_id uuid;
create unique index if not exists direct_messages_client on public.direct_messages (sender_id, client_id) where client_id is not null;
grant insert (conversation_id, body, client_id) on public.direct_messages to authenticated;

-- 2. Live updates. Skipped quietly on a database without Realtime (a local test copy).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_messages') then
      alter publication supabase_realtime add table public.direct_messages;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations') then
      alter publication supabase_realtime add table public.conversations;
    end if;
  end if;
end $$;

-- 3. Typing: only the two members may join (and send on) the private channel "conversation:<id>".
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

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists flameph_conversation_listen on realtime.messages';
    execute $p$create policy flameph_conversation_listen on realtime.messages for select to authenticated
      using (realtime.topic() like 'conversation:%' and public.can_use_conversation_channel(realtime.topic()))$p$;
    execute 'drop policy if exists flameph_conversation_send on realtime.messages';
    execute $p$create policy flameph_conversation_send on realtime.messages for insert to authenticated
      with check (realtime.topic() like 'conversation:%' and public.can_use_conversation_channel(realtime.topic()))$p$;
  end if;
end $$;

-- 4. Message text in alerts: off unless the member turns it on.
alter table public.notification_prefs add column if not exists messages_preview boolean not null default false;
