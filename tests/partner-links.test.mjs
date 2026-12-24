// Phase 7 Step 10: quick inbox and "Message"/"Call" links from the partner sites.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { partnerLinkPath, linkProblem, LINK_PROBLEM_TEXT, isLinkRef } from "../src/lib/partner-links.ts";
import { DEFAULT_CHAT_MODES, CALL_SWITCHES } from "../src/lib/chat-switches.ts";

test("a partner link carries only the site and its own chat id", () => {
  assert.equal(partnerLinkPath("marketplaceph", "shop:0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"), "/messages/link/marketplaceph/shop%3A0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0");
  assert.equal(partnerLinkPath("negosyodepot", "deal_room:11111111-1111-4111-8111-111111111111", true), "/messages/link/negosyodepot/deal_room%3A11111111-1111-4111-8111-111111111111?call=1");
  assert.throws(() => partnerLinkPath("othersite", "shop:12345678"));
  assert.equal(isLinkRef("x' or 1=1"), false);
});

test("each refusal has plain words", () => {
  assert.equal(linkProblem("not_in_chat"), "not_in_chat");
  assert.equal(linkProblem("no_partner"), "no_partner");
  assert.equal(linkProblem("blocked"), "blocked");
  assert.equal(linkProblem("new_conversation_limit"), "limit");
  assert.equal(linkProblem("anything else"), "failed");
  for (const v of Object.values(LINK_PROBLEM_TEXT)) assert.doesNotMatch(v, /encrypt|error code/i);
});

test("the Quick inbox switch exists and starts OFF; the links never start a call", () => {
  assert.equal(DEFAULT_CHAT_MODES.quick_inbox, "off");
  assert.equal(CALL_SWITCHES.quick_inbox.locked, false);
  const page = readFileSync(new URL("../src/app/(member)/messages/link/[source]/[ref]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /start_linked_chat/);
  assert.match(page, /call=ready/);
  assert.doesNotMatch(page, /start_call|createAdminClient/);
  const api = readFileSync(new URL("../src/app/api/ecosystem/chat-links/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(api, /createAdminClient|linked_threads|conversations/);
});

test("0079 only adds things and has an undo", () => {
  const m = readFileSync(new URL("../supabase/migrations/0079_partner_chat_links.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");
  assert.doesNotMatch(m, /\bdrop\b|\bdelete\b|\brename\b|alter table .* drop/i);
  assert.match(m, /revoke all on function public\.start_linked_chat\(text, text\) from public, anon/);
  assert.ok(readFileSync(new URL("../supabase/rollback/0079_partner_chat_links_undo.sql", import.meta.url), "utf8").includes("drop function if exists public.start_linked_chat"));
});
