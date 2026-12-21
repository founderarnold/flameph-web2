-- Undo for 0060_shared_stories.sql. Run only if the owner asks to take shared stories back out. Take a backup first.
-- Quicker and fully reversible: turn the switch off instead
--   update public.settings set value = value || '{"stories": false}' where key = 'ecosystem';
-- This undo stops sharing everywhere. The share_sites column is KEPT (harmless; the older website version ignores it)
-- so members' choices are not lost if the feature comes back.

begin;
update public.settings set value = value || '{"stories": false}'::jsonb where key = 'ecosystem';
drop function if exists public.set_post_share_sites(uuid, text[]);
drop trigger if exists feed_posts_zshare on public.feed_posts;
drop function if exists public.feed_posts_share_check();
drop index if exists public.feed_posts_shared_recent;
commit;
