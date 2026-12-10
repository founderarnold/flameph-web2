-- Undo 0045 (Workshop Pilot). Removes the pilot's functions, tables and columns and puts back the old
-- "any staff" rules on events, chapters and event registrations. Interest rows, notices sent and the seat status of
-- registrations made through the pilot are lost (export them first if they are needed). Every other row stays.
drop function if exists public.event_seat_counts(uuid[]);
drop function if exists public.event_cancel_seat(uuid);
drop function if exists public.event_take_seat(uuid);
drop function if exists public.workshop_city_coordinators(text);
drop function if exists public.workshop_notice_recipients(bigint);
drop function if exists public.workshop_open_session(text, timestamptz, timestamptz, text, text, int, text, text, boolean, text);
drop function if exists public.workshop_notify_manual(text, text);
drop function if exists public.workshop_demand(text, text);
drop function if exists public.workshop_counts(text, text);
drop function if exists public.workshop_interest_withdraw(text, text);
drop function if exists public.workshop_interest_save(text, text, date, text, text);
drop function if exists public.workshop_city_count(text, text);
drop table if exists public.workshop_notices;
drop table if exists public.workshop_interest;

delete from public.member_notifications where kind = 'workshop';
alter table public.member_notifications drop constraint if exists member_notifications_kind_check;
alter table public.member_notifications add constraint member_notifications_kind_check
  check (kind in ('message', 'lead', 'quote', 'request', 'notice', 'record'));
alter table public.notification_prefs drop column if exists workshops_email;
alter table public.notification_prefs drop column if exists workshops_push;

drop index if exists public.event_registrations_waitlist;
drop index if exists public.event_registrations_one_live;
alter table public.event_registrations drop constraint if exists event_registrations_via_check;
alter table public.event_registrations drop constraint if exists event_registrations_status_check;
alter table public.event_registrations drop column if exists updated_at;
alter table public.event_registrations drop column if exists waitlisted_at;
alter table public.event_registrations drop column if exists via;
alter table public.event_registrations drop column if exists status;
drop trigger if exists chapters_guard_location on public.chapters;
drop function if exists public.chapters_guard_location();
alter table public.chapters drop column if exists city_code;
drop index if exists public.events_program_city;
alter table public.events drop constraint if exists events_session_check;
alter table public.events drop constraint if exists events_program_key_check;
alter table public.events drop column if exists session;
alter table public.events drop column if exists city_code;
alter table public.events drop column if exists program_key;

drop policy if exists regs_staff on public.event_registrations;
create policy regs_staff on public.event_registrations for update using (public.is_staff());
drop policy if exists regs_self on public.event_registrations;
create policy regs_self on public.event_registrations for select using (user_id = auth.uid() or public.is_staff());
drop policy if exists chapters_leader_update on public.chapters;
drop policy if exists chapters_leader_read on public.chapters;
drop policy if exists chapters_editors_all on public.chapters;
create policy chapters_staff_all on public.chapters for all using (public.is_staff()) with check (public.is_staff());
drop policy if exists events_leader_update on public.events;
drop policy if exists events_leader_insert on public.events;
drop policy if exists events_leader_read on public.events;
drop policy if exists events_editors_all on public.events;
create policy events_staff_all on public.events for all using (public.is_staff()) with check (public.is_staff());

drop function if exists public.workshop_covers(text);
drop function if exists public.my_chapter_ids();
drop function if exists public.workshop_member_verified(uuid);
drop function if exists public.workshop_settings();
delete from public.settings where key = 'workshop_pilot';
