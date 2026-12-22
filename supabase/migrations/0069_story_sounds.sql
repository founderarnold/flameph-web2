-- 0069: a background sound on a member's story (owner request, 22 Dec 2026: full-screen stories like Facebook's, with
-- "a list of free to use background sounds for stories").
--
-- Stories stay member posts with a photo or video (no separate stories table). The member may pick one of FLAME PH's
-- own sounds when posting (made from scratch, public domain: public/sounds/stories). Only the sound's short name is
-- kept here; the list of names lives in the website (src/lib/story-sounds.ts), so a new sound needs no database change.
--
-- Additive only. No row is deleted and no existing value is changed (every existing post starts with no sound).
--   1. feed_posts.story_sound: the sound's short name, or null for none. Lower-case letters, digits and dashes only.
--
-- The Stories row reads with the existing feed_posts_recent index (0017). Members already add posts through row level
-- security on feed_posts; the new column follows the same rules.
-- Undo: supabase/rollback/0069_story_sounds_undo.sql.

begin;

-- 1. The sound.
alter table public.feed_posts add column if not exists story_sound text;
alter table public.feed_posts drop constraint if exists feed_posts_story_sound_check;
alter table public.feed_posts add constraint feed_posts_story_sound_check
  check (story_sound is null or story_sound ~ '^[a-z0-9-]{1,40}$');

commit;
