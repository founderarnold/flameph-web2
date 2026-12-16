-- 0053 Phone alerts that are easy to notice (owner request, 14 Dec 2026).
-- Additive only: four new notification choice columns (with defaults), two new notice kinds, one new settings row.
-- No table is created, no column or row is dropped, no existing value is changed. Row level security is unchanged
-- (notification_prefs: each member only their own row; member_notifications: written by the server only).
--
--   1. notification_prefs: "My applications" (phone + email, ON by default: the member asked for a decision) and
--      "Admin alerts (team only)" (phone ON, email OFF: the email already goes to the shared FLAME PH inbox).
--   2. member_notifications.kind also allows 'application' and 'staff', so the Inbox can label them.
--   3. settings row phone_alerts: both switches OFF ("staff" and "applicants"). Not public. Only admins change it in
--      Admin > Settings > Phone alerts. While OFF, nobody new is messaged (test copies go to the admin who pressed).
--
-- Undo: supabase/rollback/0053_phone_alerts_undo.sql. Applied inside one transaction (begin/commit), like 0045-0052.


-- 1. Notification choices.
alter table public.notification_prefs add column if not exists applications_push boolean not null default true;
alter table public.notification_prefs add column if not exists applications_email boolean not null default true;
alter table public.notification_prefs add column if not exists staff_push boolean not null default true;
alter table public.notification_prefs add column if not exists staff_email boolean not null default false;

-- 2. Notice kinds (0045's list plus two).
alter table public.member_notifications drop constraint if exists member_notifications_kind_check;
alter table public.member_notifications add constraint member_notifications_kind_check
  check (kind in ('message', 'lead', 'quote', 'request', 'notice', 'record', 'workshop', 'application', 'staff'));

-- 3. Switches, both OFF. Kept as they are if the row already exists.
insert into public.settings (key, value, is_public)
values ('phone_alerts', '{"staff": false, "applicants": false}'::jsonb, false)
on conflict (key) do nothing;


-- Checks to run after applying (each should return the value shown):
--   a. select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'notification_prefs'
--        and column_name in ('applications_push', 'applications_email', 'staff_push', 'staff_email');        -- 4
--   b. select pg_get_constraintdef(oid) like '%application%staff%' from pg_constraint
--        where conname = 'member_notifications_kind_check';                                                   -- true
--   c. select value from public.settings where key = 'phone_alerts';             -- {"staff": false, "applicants": false}
--   d. select is_public from public.settings where key = 'phone_alerts';                                       -- false
--   e. select relrowsecurity from pg_class where oid in ('public.notification_prefs'::regclass,
--        'public.member_notifications'::regclass);                                                       -- true, true
