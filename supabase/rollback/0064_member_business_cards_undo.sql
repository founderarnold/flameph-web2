-- Undo 0064: removes the four read-only functions. No data is touched (0064 created no table and changed no row).
begin;
drop function if exists public.member_business_card(text);
drop function if exists public.mutual_friends(uuid[]);
drop function if exists public.member_photos(uuid[]);
drop function if exists public.member_photo_of(uuid);
commit;
