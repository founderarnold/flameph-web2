-- Approved / Not approved on role sign-ups (1 Dec 2026).
-- The four role dashboards (fulfillment hub operator, volunteer professional, resource speaker, affiliate) show the
-- member their own sign-up from the form inbox (submissions). Until now the inbox only had a work status
-- (new / contacted / done), so a finished sign-up could only say "Reviewed by our team". This adds a separate decision:
--   approval     'pending' (default, nothing decided yet) | 'approved' | 'not_approved'
--   approval_at  when an admin last set the decision
--   approval_by  which admin set it
-- The work status (new / contacted / done) is unchanged and keeps working exactly as before.
--
-- Additive only: three new columns on an existing table, every existing row becomes 'pending'. No table, row, role,
-- function, trigger or policy is added or removed. No membership or entitlement logic is touched.
-- Row level security: submissions already has RLS on, with one policy submissions_admin (admins only, read and write).
-- The new columns are covered by that same policy, so members and visitors still cannot read or change any row
-- directly; a member sees only their own sign-up's decision through the server (src/lib/role-signups-server.ts).
-- RLS is re-asserted below (no change if already on).
-- The site keeps working before this is applied (dashboards show the old wording) and after it.
-- Rollback: supabase/rollback/0044_signup_approval_undo.sql

alter table public.submissions add column if not exists approval text not null default 'pending';
alter table public.submissions add column if not exists approval_at timestamptz;
alter table public.submissions add column if not exists approval_by uuid references auth.users(id) on delete set null;

alter table public.submissions drop constraint if exists submissions_approval_check;
alter table public.submissions add constraint submissions_approval_check check (approval in ('pending', 'approved', 'not_approved'));

alter table public.submissions enable row level security;
