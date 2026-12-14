-- Undo for 0053_phone_alerts.sql. Run only if the owner asks to take the phone alerts update back out, after turning
-- both switches OFF in Admin > Settings > Phone alerts. Take a backup first.
-- Notices already saved with the new kinds are relabelled as general notices (kept, not deleted). The four choice
-- columns and the settings row are KEPT (harmless; the older website version ignores them).

begin;
update public.member_notifications set kind = 'notice' where kind in ('application', 'staff');
alter table public.member_notifications drop constraint if exists member_notifications_kind_check;
alter table public.member_notifications add constraint member_notifications_kind_check
  check (kind in ('message', 'lead', 'quote', 'request', 'notice', 'record', 'workshop'));
update public.settings set value = '{"staff": false, "applicants": false}'::jsonb where key = 'phone_alerts';
commit;
