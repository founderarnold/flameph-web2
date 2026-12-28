-- Undo for 0082_share_link_opens.sql. Run only if the owner asks to take the counting of opened links back out.
-- Take a backup first: this DELETES every open count. Points, links and invites are not touched.
-- The website keeps working without it (opens are not counted, and My links says so).

begin;
drop function if exists public.share_open_totals();
drop function if exists public.share_open_record(text, text, uuid, text);
drop table if exists public.share_link_opens;
commit;
