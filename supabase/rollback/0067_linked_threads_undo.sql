-- Undo for 0067_linked_threads.sql. Run only if the owner asks to take the one inbox back out. Take a backup first.
-- The linked_threads rows hold no message text (only titles, names, links and unread counts), and every site still has
-- its own copy of every chat, so removing the table loses nothing that can't be sent again.
-- Log rows that say 'chat_thread' are kept, so the log's purpose list keeps that value. The anon revoke from 0067 step 6
-- is kept (it only closes access).

begin;
update public.settings set value = value || '{"chats": false}'::jsonb where key = 'ecosystem';
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'linked_threads') then
    alter publication supabase_realtime drop table public.linked_threads;
  end if;
end $$;
drop function if exists public.unread_linked_threads();
drop function if exists public.unread_chats_for(uuid);
drop table if exists public.linked_threads;
commit;
