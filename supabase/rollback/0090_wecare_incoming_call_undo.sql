-- Undo 0090. Calls keep working; WeCare only stops showing them. Safe while the site is live: it answers "no calls" without this function.
drop function if exists public.care_ringing(uuid);
