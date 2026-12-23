// FLAME PH Chat, Phase 1 (owner said yes 23 Dec 2026): instant messages, safe retries, private alerts, scam warning.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const load = async (p) => import(toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText));
const S = await load("src/lib/scam-check.ts");

test("scam warning: pay-first phrases, wallet or bank with a number, and requests for codes", () => {
  for (const t of ["Bayad muna po bago ko ipadala", "Please pay first then we ship", "Need advance payment po", "Reservation fee 500 lang"])
    assert.equal(S.scamHint(t), "payment", t);
  for (const t of ["GCash 0917 123 4567 po", "send to gcash +63 917-123-4567", "BDO account number 001234567890", "Maya 09171234567"])
    assert.equal(S.scamHint(t), "payment", t);
  for (const t of ["Pakisend po yung OTP", "What is the one-time PIN you got?", "Give me your password para ma-setup ko", "Ano yung CVV ng card mo?"])
    assert.equal(S.scamHint(t), "secret", t);
});

test("scam warning: ordinary business talk stays quiet", () => {
  for (const t of ["Hi! How much for 100 pcs?", "We deliver to Laguna every Tuesday.", "I forgot my password, how do I reset it?",
    "Call me at 0917 123 4567", "We accept GCash on the official order page", "Order #12345 is ready", "", null, undefined])
    assert.equal(S.scamHint(t), null, String(t));
  assert.ok(S.SCAM_TEXT.payment.includes("official order") && S.SCAM_TEXT.secret.includes("OTP"));
});

test("0066: client id makes retries safe; live updates and typing follow the conversation's members; alert text off by default", async () => {
  const sql = await read("supabase/migrations/0066_messages_live.sql");
  assert.match(sql, /create unique index if not exists direct_messages_client on public\.direct_messages \(sender_id, client_id\) where client_id is not null/);
  assert.match(sql, /grant insert \(conversation_id, body, client_id\) on public\.direct_messages to authenticated/);
  assert.match(sql, /alter publication supabase_realtime add table public\.direct_messages/);
  assert.match(sql, /alter publication supabase_realtime add table public\.conversations/);
  assert.match(sql, /auth\.uid\(\) in \(c\.member_a, c\.member_b\)/);
  assert.match(sql, /is_blocked_between/);
  assert.match(sql, /on realtime\.messages for select to authenticated/);
  assert.match(sql, /messages_preview boolean not null default false/);
  assert.doesNotMatch(sql, /disable row level security|drop table|grant (select|insert|update|delete)[^;]* to anon/i);
  const undo = await read("supabase/rollback/0066_messages_live_undo.sql");
  assert.match(undo, /drop column if exists client_id/);
});

test("live chat screen: no full-page refresh, retry, drafts, older pages, typing, scam note, plain form fallback", async () => {
  const page = await read("src/app/(member)/messages/[id]/page.tsx");
  assert.doesNotMatch(page, /AutoRefresh/);
  assert.match(page, /<ChatRoom /);
  assert.match(page, /InvestorWarning compact/); // investor warning stays
  const room = await read("src/components/messages/ChatRoom.tsx");
  for (const s of ["postgres_changes", "private: true", "sendMessageLive", "Retry", "flameph_draft_", "Load earlier messages", "is typing", "scamHint", "action={sendMessage}", "catchUp", "data-chat-composer", "text-[16px]"])
    assert.ok(room.includes(s), s);
  const list = await read("src/app/(member)/messages/page.tsx");
  assert.match(list, /<ConversationsLive me=\{user\.id\} renderId=/);
});

test("alerts: message text only when the receiver turned it on; same client id returns the saved message", async () => {
  const a = await read("src/app/account/message-actions.ts");
  assert.match(a, /messages_preview/);
  assert.match(a, /showText \? preview : "Open FLAME PH to read it\."/);
  assert.match(a, /error\.code === "23505"/);
  assert.match(a, /\.eq\("client_id", cid\)/);
  const settings = await read("src/app/account/settings/page.tsx");
  assert.match(settings, /name="messages_preview"/);
  assert.match(await read("src/app/account/notification-actions.ts"), /row\.messages_preview = fd\.get\("messages_preview"\) === "on"/);
});
