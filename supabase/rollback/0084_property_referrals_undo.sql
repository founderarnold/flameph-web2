-- Undo for 0084_property_referrals.sql. Run only if the owner asks to take referral tracking back out.
-- Take a backup first: this DELETES the record of who introduced whom. Requests, chats, partners and properties are not
-- touched, and each request still says who referred it in its own answers. The website keeps working without it.

begin;
drop function if exists public.property_referral_add(uuid, text, uuid, uuid, text);
drop function if exists public.property_phone_key(text);
drop table if exists public.property_referrals;
commit;
