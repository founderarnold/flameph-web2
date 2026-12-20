-- Undo for 0058_site_alerts.sql. Run only if the owner asks to take NegosyoDepot alerts back out. Take a backup first.
-- Turn the alerts off first (Admin, or: update public.settings set value = value || '{"alerts": false}' where key = 'ecosystem').
-- Alerts already in members' Inboxes are kept and relabelled as general notices (not deleted). The new columns, the
-- unique index and the two choice columns are KEPT (harmless; the older website version ignores them). Log rows that
-- say 'site_alert' are kept too, so the log's purpose list keeps that value.

begin;
update public.member_notifications set kind = 'notice' where kind = 'site';
alter table public.member_notifications drop constraint if exists member_notifications_kind_check;
alter table public.member_notifications add constraint member_notifications_kind_check
  check (kind in ('message', 'lead', 'quote', 'request', 'notice', 'record', 'workshop', 'application', 'staff'));
update public.settings set value = value || '{"alerts": false}'::jsonb where key = 'ecosystem';
commit;
