-- Undo 0066: instant messages. Messages themselves are kept; only the new column, index, live updates, typing
-- channel rules and the alert-text choice are removed. After this, Messages falls back to checking every 15 seconds
-- only if the 0066 app code is also rolled back (the app still works without live updates, just slower).
begin;
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists flameph_conversation_listen on realtime.messages';
    execute 'drop policy if exists flameph_conversation_send on realtime.messages';
  end if;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_messages') then
    alter publication supabase_realtime drop table public.direct_messages;
  end if;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations') then
    alter publication supabase_realtime drop table public.conversations;
  end if;
end $$;
drop function if exists public.can_use_conversation_channel(text);
revoke insert (client_id) on public.direct_messages from authenticated;
drop index if exists public.direct_messages_client;
alter table public.direct_messages drop column if exists client_id;
alter table public.notification_prefs drop column if exists messages_preview;
commit;
