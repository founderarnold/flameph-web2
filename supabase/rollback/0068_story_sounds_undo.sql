-- Undo for 0068_story_sounds.sql. Run only if the owner asks to take story sounds back out. Take a backup first.
-- The website works without the column (stories just play without a sound), so the undo can run at any time.

begin;
alter table public.feed_posts drop constraint if exists feed_posts_story_sound_check;
alter table public.feed_posts drop column if exists story_sound;
commit;
