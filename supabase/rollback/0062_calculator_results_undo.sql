-- Undo for 0062_calculator_results.sql. Run only if the owner asks to take Calculators Plus back out. Take a backup first.
-- Members can no longer save or share results; saved rows are KEPT (nothing is deleted) and stay readable by their owner.
begin;
drop policy if exists calculator_results_plus_add on public.calculator_results;
revoke insert on public.calculator_results from authenticated;
update public.calculator_results set shared = false where shared;
drop function if exists public.share_calculator_result(uuid, boolean);
commit;
