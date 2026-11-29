-- More profile types. Additive only: widens the list of allowed values for profiles.member_type (added in 0026).
--
--   business                 Business owner or MSME (unchanged; still the default for every member)
--   aspiring_entrepreneur    NEW  Employed now, planning or starting a business
--   professional_expert      NEW  Professional or service expert who serves MSMEs (accounting, legal, marketing, IT ...)
--   manufacturer_supplier    NEW  Manufacturer, importer, distributor or supplier
--   community_leader         NEW  Barangay, LGU office, cooperative, association, school or NGO leader
--   investor_funder          Investor or funder (unchanged; the investor warning and all holds stay exactly as in 0026)
--
-- No table, column, function, trigger or policy is added or changed. Row level security on profiles is untouched.
-- Every existing member keeps the type they have today. The investor rules only look for 'investor_funder', so the
-- new types never get, and never escape, the investor warning.
-- Rollback: supabase/rollback/0042_more_member_types_undo.sql

alter table public.profiles drop constraint if exists profiles_member_type;
alter table public.profiles add constraint profiles_member_type check (member_type in (
  'business', 'aspiring_entrepreneur', 'professional_expert', 'manufacturer_supplier', 'community_leader', 'investor_funder'
));
