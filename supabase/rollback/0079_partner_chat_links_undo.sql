-- Undo 0079. Removes only what 0079 added. Chats started through it stay (they are normal FLAME PH chats).
drop function if exists public.start_linked_chat(text, text);
drop index if exists public.linked_threads_source_ref;
