-- Undo for 0085_property_buyers.sql. Run only if the owner asks to take the buyer details form back out.
-- Take a backup first: this DELETES every buyer's details. Requests, reference numbers, referrals and chats are not touched.

begin;
drop table if exists public.property_buyers;
commit;
