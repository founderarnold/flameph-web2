// FLAME PH Chat, Phase 2: one inbox at flameph.org/messages for chats on all four sites (database update 0067).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const load = async (p) => import(toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText));
const L = await load("src/lib/linked-threads.ts");

const SUB = "0f8b2c1e-1111-4222-8333-444455556666";
const ID = "11111111-2222-4333-8444-555566667777";
const NOW = Date.parse("2026-12-22T12:00:00Z");
const good = { sub: SUB, ref: "mph:shop:abcd1234", kind: "shop", title: "Mango jam 250g", other: "Tindahan ni Ana", path: `/messages/${ID}`, unread: 2, last_at: "2026-12-22T11:59:00Z" };

test("a site's chat update: only the site's own chat pages, chat kinds and plain words", () => {
  const ok = L.cleanThread("marketplaceph", good, NOW);
  assert.equal(ok.ok, true);
  assert.equal(ok.business, false);
  assert.equal(L.cleanThread("marketplaceph", { ...good, kind: "job", path: `/jobs/messages/${ID}` }, NOW).ok, true);
  assert.equal(L.cleanThread("managerspizza", { ...good, kind: "order" }, NOW).ok, true);
  assert.equal(L.cleanThread("managerspizza", { ...good, kind: "branch" }, NOW).ok, true);
  assert.equal(L.cleanThread("negosyodepot", { ...good, kind: "deal_room", path: `/#/inbox/deal_room/${ID}` }, NOW).ok, true);

  const bad = (source, change, reason) => assert.deepEqual(L.cleanThread(source, { ...good, ...change }, NOW), { ok: false, reason }, JSON.stringify(change));
  bad("marketplaceph", { sub: "not-a-sub" }, "sub");
  bad("marketplaceph", { ref: "x" }, "ref");
  bad("marketplaceph", { kind: "order" }, "kind"); // Manager's Pizza's kind, not MarketplacePH's
  bad("marketplaceph", { title: "" }, "title");
  bad("marketplaceph", { title: "Visit www.evil.example" }, "link_in_text");
  bad("marketplaceph", { other: "<b>Ana</b>" }, "link_in_text");
  bad("marketplaceph", { path: "https://evil.example/messages/1" }, "path");
  bad("marketplaceph", { path: `//evil.example/messages/${ID}` }, "path");
  bad("marketplaceph", { path: `/admin/${ID}` }, "path");
  bad("managerspizza", { kind: "order", path: `/jobs/messages/${ID}` }, "path");
  bad("marketplaceph", { unread: -1 }, "unread");
  bad("marketplaceph", { unread: 1.5 }, "unread");
  bad("marketplaceph", { last_at: "2026-12-22T13:00:00Z" }, "last_at"); // an hour in the future
  bad("marketplaceph", { last_at: "yesterday" }, "last_at");
  assert.equal(L.cleanThread("marketplaceph", { ...good, unread: 5000 }, NOW).unread, 999);
  assert.equal(L.cleanThread("negosyodepot", { ...good, kind: "deal_room", path: `/#/inbox/deal_room/${ID}`, unread: 1, add: true }, NOW).add, true);
  bad("negosyodepot", { kind: "deal_room", path: `/#/inbox/deal_room/${ID}`, unread: 0, add: true }, "unread");
  bad("negosyodepot", { kind: "deal_room", path: `/#/inbox/deal_room/${ID}`, unread: 50, add: true }, "unread");
  assert.equal(L.cleanThread("marketplaceph", { ...good, title: "  Mango\n jam  " }, NOW).title, "Mango jam");
});

test("opening a chat goes through that site's own FLAME PH sign-in, to listed chat pages only", () => {
  assert.equal(L.openHref("marketplaceph", `/messages/${ID}`), `https://www.marketplaceph.com/auth/flame/start?next=${encodeURIComponent(`/messages/${ID}`)}`);
  assert.equal(L.openHref("managerspizza", `/messages/${ID}`), `https://www.managerspizza.com/auth/flame/start?next=${encodeURIComponent(`/messages/${ID}`)}`);
  assert.match(L.openHref("negosyodepot", `/#/inbox/supplier_request/${ID}`), /^https:\/\/www\.negosyodepot\.com\/auth\/flame\/start\?mode=login&next=%2F%23%2Finbox/);
  assert.equal(L.openHref("evil", `/messages/${ID}`), null);
  assert.equal(L.openHref("marketplaceph", "/admin"), null);
});

test("filters: unknown values fall back to All", () => {
  assert.equal(L.cleanFilter("unread"), "unread");
  assert.equal(L.cleanFilter("managerspizza"), "managerspizza");
  assert.equal(L.cleanFilter("<script>"), "all");
  assert.equal(L.cleanFilter(undefined), "all");
});

test("0067: members read and hide only their own rows; only the server writes; no message text", async () => {
  const sql = await read("supabase/migrations/0067_linked_threads.sql");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /for select to authenticated using \(user_id = auth\.uid\(\)\)/);
  assert.match(sql, /grant update \(hidden_at\) on public\.linked_threads to authenticated/);
  assert.match(sql, /revoke all on public\.linked_threads from anon, authenticated/);
  assert.match(sql, /grant execute on function public\.unread_chats_for\(uuid\) to service_role/);
  assert.match(sql, /revoke all on function public\.unread_chats_for\(uuid\) from public, anon, authenticated/);
  assert.match(sql, /revoke execute on function public\.can_use_conversation_channel\(text\) from anon/);
  assert.doesNotMatch(sql, /\bbody\b|preview text|message_text/);
  const undo = await read("supabase/rollback/0067_linked_threads_undo.sql");
  assert.match(undo, /drop table if exists public\.linked_threads/);
});

test("chat-threads and chat-unread: signed site calls only, logged, rate limited, off switch", async () => {
  const route = await read("src/app/api/ecosystem/chat-threads/route.ts");
  assert.match(route, /readSiteCall\(admin, req, "chat-thread"\)/);
  assert.match(route, /isChatSource\(call\.client\)/);
  assert.match(route, /checkRateLimit\(req, "ecosystem_api"/);
  assert.match(route, /switchOn\(admin, "chats"\)/);
  assert.match(route, /slice\(0, 20\)/);
  assert.match(route, /"chat_thread"/);
  assert.match(route, /incoming < savedAt/); // an older update never overwrites a newer one
  assert.match(route, /t\.add && incoming === savedAt/); // the same "one more" twice counts once
  const unread = await read("src/app/api/ecosystem/chat-unread/route.ts");
  assert.match(unread, /readSiteCall\(admin, req, "chat-unread"\)/);
  assert.match(unread, /unreadChatsFor\(admin, userId/); // the same number as the member's own top bar (23 Dec 2026)
  assert.doesNotMatch(unread, /from\("linked_threads"\)/); // only the total, never the rows
});

test("/messages: one list with site labels and filters; other sites' chats open there; top bar counts them", async () => {
  const page = await read("src/app/(member)/messages/page.tsx");
  assert.match(page, /from\("linked_threads"\)/);
  assert.match(page, /\.is\("hidden_at", null\)/);
  assert.match(page, /openHref\(t\.source, t\.path\)/);
  assert.match(page, /FILTERS/);
  assert.match(page, /hideLinkedThread/);
  assert.match(page, /other\.error( \|\| !sw\.on\.hub)? \? \[\]/); // works before 0067 (FLAME PH messages only)
  const shell = await read("src/lib/member-shell-data.ts");
  assert.match(shell, /from\("linked_threads"\)\.select\("source, unread"\)/);
  const live = await read("src/components/messages/ConversationsLive.tsx");
  assert.match(live, /table: "linked_threads", filter: `user_id=eq\.\$\{me\}`/);
  const actions = await read("src/app/account/message-actions.ts");
  assert.match(actions, /from\("linked_threads"\)\.update\(\{ hidden_at: /);
});
