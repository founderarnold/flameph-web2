-- Undo for 0087_property_viewings.sql. Run only if the owner asks to take "Book a viewing" back out.
-- Take a backup first: this DELETES every viewing that was asked for or confirmed.
-- Properties, requests, chats, referrals and follow-ups are not touched.

begin;
drop table if exists public.property_viewings;
commit;
