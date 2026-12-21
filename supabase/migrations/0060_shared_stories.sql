-- 0060: a member may show a post's photo or video as a story on the other FLAME PH sites (owner request, 20 Dec 2026).
--
-- Why: members want their posts recognized across the whole ecosystem. When posting on flameph.org they can tick
-- "Also show on NegosyoDepot.com / MarketplacePH.com / ManagersPizza.com". FLAME PH stays the only place posts are
-- kept; the other sites read the shared stories from /api/ecosystem/stories (server key, never the browser).
--
-- Additive only. No row is deleted and no existing value is changed (every existing post starts with no sites).
--   1. feed_posts.share_sites: the sites the author chose (empty = only flameph.org). Only those three sites.
--   2. feed_posts_share_check(): Friends-only and group posts are never shared (their audience is narrower than the
--      public stories row), and repeated sites are dropped. Runs before insert, after feed_posts_prepare.
--   3. set_post_share_sites(post, sites): the author changes or stops sharing their own post (members have no other
--      way to update a post). Anyone else: 'not_allowed'.
--   4. A small index for the stories read (newest shared posts).
--   5. settings 'ecosystem': a "stories" switch, ON unless the row already says otherwise.
--
-- Undo: supabase/rollback/0060_shared_stories_undo.sql. Tests (local copy only): supabase/tests/0060-database-tests.sql.

begin;

-- 1. The chosen sites.
alter table public.feed_posts add column if not exists share_sites text[] not null default '{}';
alter table public.feed_posts drop constraint if exists feed_posts_share_sites_check;
alter table public.feed_posts add constraint feed_posts_share_sites_check
  check (share_sites <@ array['negosyodepot', 'marketplaceph', 'managerspizza']::text[] and cardinality(share_sites) <= 3);

-- 2. Never share Friends-only or group posts; drop repeats.
create or replace function public.feed_posts_share_check() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(new.audience, 'members') <> 'members' or new.group_id is not null then
    new.share_sites := '{}';
  else
    new.share_sites := coalesce((select array_agg(distinct s order by s) from unnest(new.share_sites) s), '{}');
  end if;
  return new;
end $$;
drop trigger if exists feed_posts_zshare on public.feed_posts;
create trigger feed_posts_zshare before insert or update of share_sites on public.feed_posts
  for each row execute function public.feed_posts_share_check();

-- 3. The author changes their own choice (or stops sharing with an empty list).
create or replace function public.set_post_share_sites(p_post uuid, p_sites text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  out_sites text[];
begin
  if me is null then raise exception 'not_signed_in'; end if;
  update public.feed_posts set share_sites = coalesce(p_sites, '{}')
   where id = p_post and author_id = me
   returning share_sites into out_sites;
  if not found then raise exception 'not_allowed'; end if;
  return out_sites;
end $$;
revoke all on function public.set_post_share_sites(uuid, text[]) from public, anon;
grant execute on function public.set_post_share_sites(uuid, text[]) to authenticated;

-- 4. Newest shared posts.
create index if not exists feed_posts_shared_recent on public.feed_posts (created_at desc)
  where status = 'published' and share_sites <> '{}';

-- 5. The off switch (ON by default).
update public.settings set value = coalesce(value, '{}'::jsonb) || '{"stories": true}'::jsonb
 where key = 'ecosystem' and not (coalesce(value, '{}'::jsonb) ? 'stories');

commit;
