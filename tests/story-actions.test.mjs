// Stories behave the same on every FLAME PH site (owner, 23 Dec 2026): a heart or a reply on MarketplacePH, NegosyoDepot
// or Manager's Pizza is saved on flameph.org server-to-server (0072), so the member never jumps to flameph.org.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const src = ts.transpileModule(await read("src/lib/story-actions.ts"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const A = await import(`data:text/javascript;base64,${Buffer.from(src).toString("base64")}`);
const SUB = "11111111-1111-4111-8111-111111111111", POST = "22222222-2222-4222-8222-222222222222";

test("only well-formed story actions are accepted", () => {
  assert.deepEqual(A.cleanStoryAction({ sub: SUB, post: `${POST}:1`, action: "react", kind: "love" }), { ok: true, sub: SUB, post: POST, action: "react", kind: "love" });
  assert.equal(A.cleanStoryAction({ sub: SUB, post: POST, action: "react", kind: "angry" }).ok, false);
  assert.equal(A.cleanStoryAction({ sub: "x", post: POST, action: "unreact" }).ok, false);
  assert.equal(A.cleanStoryAction({ sub: SUB, post: "drop table", action: "unreact" }).ok, false);
  assert.equal(A.cleanStoryAction({ sub: SUB, post: POST, action: "delete" }).ok, false);
  assert.deepEqual(A.cleanStoryAction({ sub: SUB, post: POST, action: "reply", text: "   " }), { ok: false, reason: "empty" });
  assert.equal(A.cleanStoryAction({ sub: SUB, post: POST, action: "reply", text: "x".repeat(900) }).text.length, 500);
});

test("database refusals become short codes the other site can explain", () => {
  assert.equal(A.storyActionError("blocked_words"), "blocked_words", "longest first: not read as blocked");
  assert.equal(A.storyActionError("ERROR: blocked"), "blocked");
  assert.equal(A.storyActionError("message_rate_limit"), "message_rate_limit");
  assert.equal(A.storyActionError("Could not find the function public.site_story_action"), "unavailable", "before 0072");
  assert.equal(A.storyActionError("boom"), "failed");
});

test("the route: signed site calls only, the member's own sign-in, the stories switch, logged, no service-role reads of chats", async () => {
  const r = await read("src/app/api/ecosystem/story-actions/route.ts");
  assert.match(r, /readSiteCall\(admin, req, "story-action"\)/);
  assert.match(r, /isShareSite\(call\.client\)/);
  assert.match(r, /userForSub\(admin, site, a\.sub\)/);
  assert.match(r, /switchOn\(admin, "stories"\)/);
  assert.match(r, /rpc\("site_story_action"/);
  assert.match(r, /log\(admin, site, userId, "story_action"/);
  assert.doesNotMatch(r, /from\("direct_messages"\)/, "the route never reads or writes messages directly");
  assert.doesNotMatch(r, /access-control-allow-origin/i, "no browser can call it");
  const alert = await read("src/lib/story-reply-alert.ts");
  assert.match(alert, /select\("id", \{ count: "exact", head: true \}\)/, "only a count, never message text");
  assert.doesNotMatch(alert, /select\("[^"]*body/);
});

test("0072 is additive, browsers cannot run it, it acts as the member, with an undo and local tests", async () => {
  const m = await read("supabase/migrations/0072_site_story_actions.sql");
  assert.doesNotMatch(m, /\b(drop table|delete from public\.(?!feed_reactions)|truncate|disable row level security|alter table [^;]* rename)\b/i);
  assert.match(m, /revoke all on function public\.site_story_action\(text, uuid, uuid, text, text\) from public, anon, authenticated;/);
  assert.match(m, /grant execute on function public\.site_story_action\(text, uuid, uuid, text, text\) to service_role;/);
  assert.match(m, /set_config\('request\.jwt\.claims', json_build_object\('sub', p_member, 'role', 'authenticated'\)/);
  assert.match(m, /p_site = any \(post\.share_sites\)/);
  assert.match(m, /interval '3 days'/);
  assert.match(m, /public\.start_conversation\(post\.author_id\)/);
  assert.match(m, /'chat_thread', 'story_action'/);
  assert.match(await read("supabase/rollback/0072_site_story_actions_undo.sql"), /drop function if exists public\.site_story_action/);
  const t = await read("supabase/tests/0072-database-tests.sql");
  for (const s of ["a signed-in member cannot run it from the browser", "a stranger reads none of the chat", "blocked: no reply", "the 30-in-10-minutes limit still holds", "shared to MarketplacePH, not NegosyoDepot"]) assert.ok(t.includes(s), s);
});

test("the viewer: partner sites with react and reply stay on their page; outside links open in a new tab", async () => {
  const v = await read("src/lib/story-viewer.js");
  assert.match(v, /function handsOver\(o\) \{ return o\.mode === "partner" && typeof o\.reply !== "function"; \}/);
  assert.match(v, /if \(handsOver\(S\.opts\)\) \{ root\.location\.href = handoff\(it, text\); return; \}/, "older pages still hand over");
  assert.match(v, /a\.target = "_blank"; a\.rel = "noopener"/);
  assert.match(v, /typeof ok === "string" && ok \? ok : "Not saved/);
  assert.match(v, /sentLabel/);
});
