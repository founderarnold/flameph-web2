-- Undo for 0083_property_listings.sql. Run only if the owner asks to take the property pilot back out.
-- Take a backup first: this DELETES every property posted. Photos stay in the media bucket. Chats, requests, points and
-- Share and earn offers are not touched. The website keeps working without it (the property pages say none are posted).

begin;
drop trigger if exists share_campaigns_no_property_t on public.share_campaigns;
drop function if exists public.share_campaigns_no_property();
drop table if exists public.property_listings;
drop function if exists public.property_listings_guard();
drop sequence if exists public.property_listing_no;
commit;
