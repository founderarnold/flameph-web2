-- Undo for 0054_social_communities.sql. Run only if the owner asks to take the Community Reach registry back out.
-- Take a backup first: this DELETES every community and every count entered since 0054 (the count history is
-- append-only, so its guard is dropped first). The website version before 0054 never reads these tables.

begin;
drop function if exists public.community_reach_summary();
drop function if exists public.community_history(uuid);
drop function if exists public.community_record_counts(jsonb);
drop function if exists public.community_set_status(uuid, text);
drop function if exists public.community_save(uuid, jsonb);
drop function if exists public.community_admin_list();
drop function if exists public.community_guard();
drop trigger if exists social_community_counts_append_only on public.social_community_counts;
drop table if exists public.social_community_counts;
drop table if exists public.social_communities;
drop function if exists public.social_counts_append_only();
drop function if exists public.social_communities_touch();
drop function if exists public.social_url_key(text);
drop function if exists public.social_url_ok(text, text);
drop function if exists public.social_platform_keys();
delete from public.settings where key = 'community_reach';
commit;
