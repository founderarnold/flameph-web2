-- Undo for 0052_reports_promotion.sql. Run only if the owner asks to take Phase 8 back out, after turning the
-- "reports" and "public_feed" switches OFF in Admin > Settings. Take a backup first.
-- It puts the 0046 ad_metric_record() back and removes the Phase 8 functions. NO DATA IS DROPPED: the checklist
-- (promo_deliverables + its history), the feed approval columns on ad_campaigns and every daily number are KEPT for
-- reconciliation; with the functions gone nobody can read or change them from the website.

begin;

-- 0046's ad_metric_record(), as it was.
create or replace function public.ad_metric_record(p_campaign uuid, p_placement text, p_kind text, p_fingerprint text)
returns boolean language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Manila')::date; fresh boolean;
begin
  if p_kind not in ('view', 'click', 'qr_scan') or not (p_placement = any (public.ad_placement_keys())) then raise exception 'bad_input'; end if;
  if not exists (select 1 from public.ad_campaigns c where c.id = p_campaign and c.status = 'approved') then return false; end if;
  insert into public.ad_metric_seen (fingerprint, seen_on) values (p_fingerprint, today) on conflict do nothing;
  get diagnostics fresh = row_count;
  if not fresh then return false; end if;
  insert into public.ad_metrics_daily (campaign_id, placement, day, views, clicks, qr_scans)
  values (p_campaign, p_placement, today, (p_kind = 'view')::int, (p_kind = 'click')::int, (p_kind = 'qr_scan')::int)
  on conflict (campaign_id, placement, day) do update set
    views = ad_metrics_daily.views + excluded.views, clicks = ad_metrics_daily.clicks + excluded.clicks,
    qr_scans = ad_metrics_daily.qr_scans + excluded.qr_scans;
  return true;
end $$;
revoke all on function public.ad_metric_record(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ad_metric_record(uuid, text, text, text) to service_role;

drop function if exists public.ad_report_totals(date, date);
drop function if exists public.ad_feed_approve(uuid, boolean);
drop function if exists public.ad_feed_state(uuid);
drop function if exists public.ad_public_feed();
drop function if exists public.ad_feed_hash(uuid);
drop function if exists public.promo_sync_offers();
drop function if exists public.promo_add(uuid, uuid, text, text, text, date, date);
drop function if exists public.promo_plan(uuid, text, date, text);
drop function if exists public.promo_approve(uuid, boolean);
drop function if exists public.promo_set_status(uuid, text, date, text, text);
drop function if exists public.promo_list(text, text);
drop function if exists public.promo_history(uuid);
drop function if exists public.sponsor_promo_recap(uuid);
drop function if exists public.promo_covers(uuid);
drop function if exists public.promo_log(uuid, text, text, text);
drop function if exists public.ad_kiosk_qr_target(uuid);
drop function if exists public.ad_has_kiosk_qr(uuid);
-- Kept on purpose: promo_channel_keys() and promo_history_append_only() (the kept tables' rules use them).

commit;
