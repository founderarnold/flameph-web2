-- Undo for 0072_site_story_actions.sql. Take a backup first. Safe at any time: the other sites then go back to opening
-- flameph.org for a story reaction or reply (the website answers "unavailable" and the site shows a sign-in note).
-- Reactions and chat messages already saved stay: they are ordinary FLAME PH reactions and messages.

begin;
drop function if exists public.site_story_action(text, uuid, uuid, text, text);
-- The audit log keeps its rows; the list of purposes goes back to the one from 0067 only if no 'story_action' row exists.
do $$ begin
  if not exists (select 1 from public.ecosystem_access_log where purpose = 'story_action') then
    alter table public.ecosystem_access_log drop constraint if exists ecosystem_access_log_purpose_check;
    alter table public.ecosystem_access_log add constraint ecosystem_access_log_purpose_check
      check (purpose in ('sign_in', 'sign_in_to_hub', 'badge_check', 'session_check', 'logout_notice', 'consent_off_notice',
                         'switch_change', 'business_share', 'site_alert', 'point_event', 'points_check', 'share_offers', 'share_sale',
                         'chat_thread'));
  end if;
end $$;
commit;
