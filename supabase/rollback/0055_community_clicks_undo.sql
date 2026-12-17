-- Undo for 0055_community_clicks.sql. Run only if the owner asks to take click counting back out.
-- Take a backup first: this DELETES every click count. Duplicate-guard codes in ad_metric_seen expire by themselves.
-- The website keeps working without it (clicks are simply not counted, and Admin says counting is off).

begin;
drop function if exists public.community_click_report(int);
drop function if exists public.community_click_record(uuid, text, text, text);
drop table if exists public.social_community_clicks_daily;
commit;
