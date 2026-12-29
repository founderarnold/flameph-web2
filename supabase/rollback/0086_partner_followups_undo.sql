-- Undo for 0086_partner_followups.sql. Run only if the owner asks to take the follow-up list back out.
-- Take a backup first: this DELETES every partner's follow-up dates, notes and the people they wrote down.
-- Buyer details, introductions, requests and chats are not touched.

begin;
drop table if exists public.partner_followups;
commit;
