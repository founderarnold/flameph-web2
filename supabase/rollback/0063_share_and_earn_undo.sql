-- Undo for 0063_share_and_earn.sql. Run only if the owner asks to take Share and earn back out. Take a backup first.
-- Turns the feature off and removes its functions, so nothing new can be shared, visited, sold or released.
-- KEPT on purpose (nothing is deleted): share_campaigns, share_links, share_daily, share_visits and their rows, the new
-- ledger columns, and every ecosystem_point_events row. Points already approved stay in members' balances (they were
-- earned under the rules shown at the time); pending points stay pending and are never counted. The wider check lists
-- stay so the kept rows stay valid. The rewards notice settings stay too (harmless when nothing sends them).

begin;

update public.settings set value = value || '{"on": false}'::jsonb where key = 'share_earn';

drop function if exists public.share_discover(text);
drop function if exists public.share_campaign_totals(uuid);
drop function if exists public.share_release();
drop function if exists public.share_void(text, text);
drop function if exists public.share_sale(text, uuid, text, timestamptz);
drop function if exists public.share_visit(text, uuid, text);
drop function if exists public.share_link(uuid, uuid, text);
drop function if exists public.share_campaign_review(uuid, uuid, boolean, text);
drop function if exists public.share_campaign_set(uuid, uuid, text);
drop function if exists public.share_campaign_create(uuid, uuid, text, text, text, text, int, int, int, text);
drop function if exists public.share_allowance(uuid);
drop function if exists public.share_campaign_used(uuid);
drop function if exists public.share_member_ok(uuid);
drop function if exists public.share_period(timestamptz);
drop function if exists public.share_conf();

commit;
