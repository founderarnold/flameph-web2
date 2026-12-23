// FLAME PH Chat Phase 3 (0068): photos, PDFs and voice notes, reply, react, edit, remove, pin/mute/archive,
// message requests and search. The database checks run on a local copy (supabase/tests/0068-database-tests.sql).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sql = read("supabase/migrations/0068_chat_comforts.sql");

test("chat files live in a private bucket with a size limit and a short list of file types", () => {
  assert.match(sql, /'chat-media', 'chat-media', false, 10485760/);
  for (const t of ["image/jpeg", "application/pdf", "audio/webm", "audio/mp4"]) assert.ok(sql.includes(`'${t}'`), t);
  assert.doesNotMatch(sql, /'image\/svg\+xml'|'text\/html'|'application\/zip'/);
  // Upload only into your own folder of a chat you are in; read only while a message shows the file.
  assert.match(sql, /\(storage\.foldername\(name\)\)\[2\] = auth\.uid\(\)::text/);
  assert.match(sql, /public\.is_conversation_member\(\(\(storage\.foldername\(name\)\)\[1\]\)::uuid\)/);
  assert.match(sql, /m\.removed_at is null and m\.hidden_at is null/);
  // The send check makes sure the file is the sender's own upload in this chat, and stored.
  assert.match(sql, /raise exception 'attachment_missing'/);
});

test("edit is for the sender within 15 minutes, remove waits while a report is open, reactions use a short list", () => {
  assert.match(sql, /interval '15 minutes' then raise exception 'edit_too_late'/);
  assert.match(sql, /r\.status = 'open'[\s\S]*raise exception 'under_review'/);
  assert.match(sql, /emoji in \('👍', '❤️', '😂', '😮', '😢', '🙏', '🔥'\)/);
  // Removed reactions are not broadcast to everyone through Realtime.
  assert.doesNotMatch(sql, /add table public\.message_reactions/);
});

test("new functions are closed to signed-out visitors, and every new table has row level security", () => {
  for (const f of ["edit_message(uuid, text)", "remove_message(uuid)", "react_message(uuid, text)", "set_conversation_setting(uuid, text)", "search_my_messages(text, int)"]) {
    assert.ok(sql.includes(`revoke all on function public.${f} from public, anon;`), f);
  }
  assert.match(sql, /alter table public\.message_reactions enable row level security/);
  assert.match(sql, /alter table public\.conversation_settings enable row level security/);
});

test("old chats never move to Requests, and the undo file and local tests exist", () => {
  assert.match(sql, /Every existing chat counts as accepted by both members/);
  assert.match(read("supabase/rollback/0068_chat_comforts_undo.sql"), /drop table if exists public\.conversation_settings/);
  assert.match(read("supabase/tests/0068-database-tests.sql"), /LOCAL copy[\s\S]*rollback;\s*$/);
});

test("the chat screen still works before the database update, and uses the extras after it", () => {
  const page = read("src/app/(member)/messages/[id]/page.tsx");
  assert.match(page, /select\(LIVE_COLS_V3\)/);
  assert.match(page, /const comforts = got !== null( && sw\.on\.comforts)?;/); // 0073: the Phase 3 switch can turn it off
  const room = read("src/components/messages/ChatRoom.tsx");
  assert.match(room, /comforts && !editing && !recording/);
  assert.match(room, /uploadChatFile\(/);
  assert.match(room, /rpc\("react_message"/);
  assert.match(room, /rpc\("edit_message"/);
  assert.match(room, /rpc\("remove_message"/);
  assert.match(room, /event: "reacted"/);
  const list = read("src/app/(member)/messages/page.tsx");
  assert.match(list, /const comforts = !settingsRes\.error( && sw\.on\.comforts)?;/);
  assert.match(list, /rpc\("search_my_messages"/);
});

test("photos are made smaller on the phone, and files open only through short signed links", () => {
  const lib = read("src/lib/chat-media.ts");
  assert.match(lib, /PHOTO_MAX_SIDE = 1600/);
  assert.match(lib, /createSignedUrl\(path, 3600\)/);
  assert.doesNotMatch(lib, /getPublicUrl/);
});

test("muted chats make no sound and send no push or email", () => {
  assert.match(read("src/components/messages/ChatSounds.tsx"), /conversation_settings[\s\S]*muted/);
  assert.match(read("src/app/account/message-actions.ts"), /if \(\(muted\.data as \{ muted\?: boolean \} \| null\)\?\.muted\) return;/);
});
