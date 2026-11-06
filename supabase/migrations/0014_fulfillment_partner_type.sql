-- Phase 3: preserve the single submissions table while making the new
-- fulfillment partner-type filter efficient. Historical submissions remain
-- valid with a missing (NULL) partner_type value; no data is backfilled.
create index if not exists submissions_fulfillment_partner_type_idx
  on public.submissions (type, ((data->>'partner_type')), created_at desc)
  where type = 'fulfillment';
