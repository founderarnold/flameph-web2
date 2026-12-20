-- 0058: short alerts from NegosyoDepot in the member's FLAME PH Inbox (owner request, 20 Dec 2026).
--
-- Why: members get inquiries, RFQs, quotes, offers and deal-room messages on NegosyoDepot. They should check one place.
-- NegosyoDepot's server sends a signed call to /api/ecosystem/site-alerts with a short title, a short line and a link
-- back to NegosyoDepot. The message itself never leaves NegosyoDepot.
--
-- Additive only. No table is created or dropped, no row is deleted, no existing value is changed.
--   1. notification_prefs: "Alerts from NegosyoDepot" (phone ON, email OFF by default), like 0053's columns.
--   2. member_notifications: kind 'site' is allowed; two new columns, source (which site sent it, null = flameph.org)
--      and ref (the site's own id for the alert), unique per member and site, so a repeated call adds nothing.
--      Row level security is unchanged: members read and mark their own; only the server writes.
--   3. ecosystem_access_log: purpose 'site_alert' is allowed, so every alert (and every refusal) is logged.
--   4. settings 'ecosystem': an "alerts" switch, ON unless the row already says otherwise (Admin can turn it off).
--
-- Undo: supabase/rollback/0058_site_alerts_undo.sql. Tests (local copy only): supabase/tests/0058-database-tests.sql.

begin;

-- 1. Notification choices.
alter table public.notification_prefs add column if not exists sites_push boolean not null default true;
alter table public.notification_prefs add column if not exists sites_email boolean not null default false;

-- 2. Alerts from other FLAME PH sites.
alter table public.member_notifications add column if not exists source text;
alter table public.member_notifications add column if not exists ref text;
do $$ begin
  alter table public.member_notifications add constraint member_notifications_source_check
    check (source is null or source in ('negosyodepot'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.member_notifications add constraint member_notifications_ref_check
    check (ref is null or (source is not null and ref ~ '^[A-Za-z0-9:_-]{8,100}$'));
exception when duplicate_object then null; end $$;
-- One row per member, site and alert id. Rows without a ref (every flameph.org notice) are never matched.
create unique index if not exists member_notifications_site_ref on public.member_notifications (user_id, source, ref);

alter table public.member_notifications drop constraint if exists member_notifications_kind_check;
alter table public.member_notifications add constraint member_notifications_kind_check
  check (kind in ('message', 'lead', 'quote', 'request', 'notice', 'record', 'workshop', 'application', 'staff', 'site'));

-- 3. Audit log purpose.
alter table public.ecosystem_access_log drop constraint if exists ecosystem_access_log_purpose_check;
alter table public.ecosystem_access_log add constraint ecosystem_access_log_purpose_check
  check (purpose in ('sign_in', 'sign_in_to_hub', 'badge_check', 'session_check', 'logout_notice', 'consent_off_notice',
                     'switch_change', 'business_share', 'site_alert'));

-- 4. Off switch, ON by default. An existing "alerts" value is kept.
update public.settings set value = jsonb_build_object('alerts', true) || coalesce(value, '{}'::jsonb)
where key = 'ecosystem' and not (coalesce(value, '{}'::jsonb) ? 'alerts');

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select count(*) from information_schema.columns where table_schema = 'public'
--        and ((table_name = 'notification_prefs' and column_name in ('sites_push', 'sites_email'))
--          or (table_name = 'member_notifications' and column_name in ('source', 'ref')));                    -- 4
--   b. select pg_get_constraintdef(oid) like '%''site''%' from pg_constraint where conname = 'member_notifications_kind_check'; -- true
--   c. select pg_get_constraintdef(oid) like '%site_alert%' from pg_constraint where conname = 'ecosystem_access_log_purpose_check'; -- true
--   d. select value ->> 'alerts' from public.settings where key = 'ecosystem';                                 -- true
--   e. select relrowsecurity from pg_class where oid = 'public.member_notifications'::regclass;               -- true
