-- Undo for 0046_sponsor_campaigns.sql. Run in one transaction, after a backup.
--
-- NORMAL ROLLBACK = switches off. Turn every sponsor_pilot switch off in Admin (or step 1 below). Nothing is shown,
-- accepted or counted any more, and every captured row is kept for reconciliation. This is what the guide asks for:
-- "disable affected flags first ... preserve all captured rows ... do not drop data".
--
-- FULL REMOVAL (step 2) is only for the case where 0046 was applied and must be taken away before anyone used it.
-- It refuses to run if any of the new tables holds a row, so no sponsor, offer, kiosk, campaign or count can be lost.

-- Step 1: every switch off (keeps the row so the history of the setting stays).
update public.settings set value = jsonb_build_object('version', 1, 'sponsor_onboarding', false, 'kiosks', false,
  'campaigns', false, 'reports', false, 'public_feed', false,
  'placements', jsonb_build_object('home_sponsor_spotlight', false, 'event_meet_sponsors', false, 'events_list_block', false,
                                   'chapter_locality', false, 'directory_slot', false)), updated_at = now()
where key = 'sponsor_pilot';

-- Step 2: full removal, only when every new table is empty.
do $$
declare n bigint;
begin
  select (select count(*) from public.sponsor_applications) + (select count(*) from public.sponsor_offers)
       + (select count(*) from public.sponsor_status_history) + (select count(*) from public.event_kiosks)
       + (select count(*) from public.ad_campaigns) + (select count(*) from public.ad_campaign_placements)
       + (select count(*) from public.ad_metrics_daily) into n;
  if n > 0 then
    raise notice '0046 undo: % rows exist in the new tables. Switches are off; tables are KEPT. Export them before any removal.', n;
    return;
  end if;
  drop function if exists public.ad_metric_purge();
  drop function if exists public.ad_metric_record(uuid, text, text, text);
  drop function if exists public.event_sponsor_numbers(uuid);
  drop function if exists public.ad_cards(text, text, uuid, text, int);
  drop function if exists public.ad_campaign_review(uuid, text, text, text, int);
  drop function if exists public.sponsor_confirm(uuid, uuid);
  drop function if exists public.event_kiosk_add(uuid, text, boolean, boolean, boolean, boolean, text);
  drop function if exists public.sponsor_send_offer(uuid, text, text, text, bigint, text, jsonb, boolean, timestamptz);
  drop function if exists public.sponsor_set_status(uuid, text, text);
  drop function if exists public.sponsor_queue(text);
  drop function if exists public.ad_campaign_report(uuid);
  drop function if exists public.ad_campaign_pause(uuid);
  drop function if exists public.ad_campaign_submit(uuid);
  drop function if exists public.ad_campaign_save(uuid, uuid, text, text, text, text, uuid, text, text, text, uuid, timestamptz, timestamptz, jsonb);
  drop function if exists public.sponsor_answer_offer(uuid, text, boolean);
  drop function if exists public.sponsor_withdraw(uuid);
  drop function if exists public.sponsor_apply(uuid, uuid, text, text, text, uuid, text, text, text, text, boolean, boolean, boolean, boolean, text, text);
  drop function if exists public.sponsor_log(uuid, text, text, text);
  drop table if exists public.ad_metric_seen;
  drop table if exists public.ad_metrics_daily;
  drop table if exists public.ad_campaign_placements;
  drop table if exists public.ad_campaigns;
  drop table if exists public.event_kiosks;
  drop table if exists public.sponsor_offers;
  drop table if exists public.sponsor_status_history;
  drop function if exists public.sponsor_covers(uuid);
  drop table if exists public.sponsor_applications;
  drop function if exists public.business_is_public(uuid);
  drop function if exists public.ad_placement_keys();
  drop function if exists public.sponsor_flag(text);
  drop function if exists public.sponsor_settings();
  delete from public.settings where key = 'sponsor_pilot';
  raise notice '0046 undo: all new objects removed (they were empty).';
end $$;
