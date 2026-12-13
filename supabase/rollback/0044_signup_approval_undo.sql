-- Undo 0044. Removes the Approved / Not approved decision from the form inbox (submissions).
-- The decisions already made are lost; every other column, row and policy stays as it is.
alter table public.submissions drop constraint if exists submissions_approval_check;
alter table public.submissions drop column if exists approval_by;
alter table public.submissions drop column if exists approval_at;
alter table public.submissions drop column if exists approval;
