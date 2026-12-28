-- Undo 0081: removes start_video_call. Video call rows already saved stay (they are ordinary call history).
begin;
drop function if exists public.start_video_call(uuid);
commit;
