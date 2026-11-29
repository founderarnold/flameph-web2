-- Undo 0042. Members who picked one of the new profile types go back to 'business' (the default), then the list of
-- allowed values goes back to the two from 0026. Investor or funder members are not touched.
update public.profiles set member_type = 'business'
  where member_type in ('aspiring_entrepreneur', 'professional_expert', 'manufacturer_supplier', 'community_leader');
alter table public.profiles drop constraint if exists profiles_member_type;
alter table public.profiles add constraint profiles_member_type check (member_type in ('business', 'investor_funder'));
