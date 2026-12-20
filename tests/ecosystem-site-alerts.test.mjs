// 0058: NegosyoDepot adds short alerts to a member's FLAME PH Inbox. The database rules are tested on a local copy with
// supabase/tests/0058-database-tests.sql; this file checks the alert rules, the endpoint's safety and the migration.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = async (p) => toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const A = await import(await js("src/lib/site-alerts.ts"));
const E = await import(await js("src/lib/ecosystem.ts"));
const P = await import(await js("src/lib/notification-prefs.ts"));
const route = await read("src/app/api/ecosystem/site-alerts/route.ts");
const sql = await read("supabase/migrations/0058_site_alerts.sql");
const undo = await read("supabase/rollback/0058_site_alerts_undo.sql");
const strip = (s) => s.replace(/--.*$/gm, "");

const SUB = "11111111-1111-4111-8111-111111111111";
const ID = "22222222-2222-4222-8222-222222222222";
const good = { sub: SUB, ref: "nd:requirement_quote:42", title: "NegosyoDepot: new quote", text: "On “Bulk coffee beans”. Open NegosyoDepot to read it.", path: `/#/inbox/requirement_quote/${ID}` };

test("a good alert passes; plain text is squeezed and cut", () => {
  const a = A.cleanAlert({ ...good, title: "  NegosyoDepot:\n new   quote ", text: "x".repeat(400) });
  assert.equal(a.ok, true);
  assert.equal(a.title, "NegosyoDepot: new quote");
  assert.equal(a.text.length, 160);
  assert.equal(a.from, null);
});

test("bad alerts are refused: member code, ref, title, links in text, path", () => {
  assert.equal(A.cleanAlert({ ...good, sub: "not-a-uuid" }).reason, "sub");
  assert.equal(A.cleanAlert({ ...good, ref: "short" }).reason, "ref");
  assert.equal(A.cleanAlert({ ...good, ref: "has spaces in it" }).reason, "ref");
  assert.equal(A.cleanAlert({ ...good, title: "" }).reason, "title");
  for (const text of ["Open https://evil.example now", "see www.evil.example", "pay at evil.com", "email me@x.test", "<b>hi</b>"]) assert.equal(A.cleanAlert({ ...good, text }).reason, "link_in_text", text);
  assert.equal(A.cleanAlert({ ...good, path: "" }).reason, "path");
  assert.equal(A.cleanAlert(null).reason, "shape");
});

test("links go only to NegosyoDepot's inbox pages, through /go", () => {
  assert.ok(E.ecoTarget("negosyodepot", "/#/inbox"));
  assert.ok(E.ecoTarget("negosyodepot", `/#/inbox/deal_room/${ID}`));
  assert.ok(E.ecoTarget("negosyodepot", `/#/inbox/service_consult/${ID}`));
  assert.equal(E.ecoTarget("negosyodepot", "/#/inbox/other_kind/" + ID), null);
  assert.equal(E.ecoTarget("negosyodepot", "/#/inbox/deal_room/../../evil"), null);
  assert.equal(E.ecoTarget("negosyodepot", "https://evil.example"), null);
  const href = E.goHref("negosyodepot", `/#/inbox/deal_room/${ID}`, "to read your NegosyoDepot inbox");
  assert.ok(href.startsWith("/go/negosyodepot?") && href.length <= 300, "fits member_notifications.url");
});

test("members choose: phone ON, email OFF by default, shown in Settings for everyone", () => {
  assert.equal(P.DEFAULT_PREFS.sites_push, true);
  assert.equal(P.DEFAULT_PREFS.sites_email, false);
  assert.ok(P.visibleNotifyKeys(false).includes("sites"));
  assert.match(P.NOTIFY_TYPES.sites.help, /you read the message on NegosyoDepot/);
});

test("endpoint: signed single-use call, allowed sites only, limits, blocks, switch, log, no message content", () => {
  assert.match(route, /readSiteCall\(admin, req, "site-alert"\)/);
  assert.match(route, /SITE_ALERT_SOURCES\.includes\(call\.client\)/);
  assert.match(route, /checkRateLimit\(req, "ecosystem_api", \{ identifier: `site:\$\{call\.client\}` \}\)/);
  assert.match(route, /checkRateLimit\(req, "site_alert", \{ identifier: `\$\{call\.client\}:\$\{userId\}` \}\)/);
  assert.match(route, /\.slice\(0, 10\)/, "at most 10 alerts a call");
  assert.match(route, /switchOn\(admin, "alerts"\)/);
  assert.match(route, /userForSub\(admin, call\.client, a\.sub\)/, "member from the site's pairwise code");
  assert.match(route, /from\("member_blocks"\)/, "blocks respected");
  assert.match(route, /status !== "active"/);
  assert.match(route, /onConflict: "user_id,source,ref", ignoreDuplicates: true/, "a retry adds nothing");
  assert.match(route, /notify\(userId, "sites", \{[\s\S]*inApp: false/, "push and email follow the member's choices");
  assert.match(route, /log\(admin, call\.client, userId, "site_alert", FIELDS, "ok"/);
  assert.doesNotMatch(route, /Access-Control-Allow-Origin/);
  assert.doesNotMatch(route, /\bmessage\b\s*:/, "no message field is read");
});

test("0058 is additive and reversible", () => {
  const code = strip(sql);
  assert.doesNotMatch(code, /drop table|delete from|truncate|drop column/i);
  assert.match(code, /^begin;[\s\S]*commit;\s*$/m);
  assert.match(code, /'staff', 'site'\)\)/);
  assert.match(code, /'business_share', 'site_alert'\)\)/);
  assert.match(code, /create unique index if not exists member_notifications_site_ref on public\.member_notifications \(user_id, source, ref\)/);
  assert.match(code, /sites_push boolean not null default true/);
  assert.match(code, /sites_email boolean not null default false/);
  assert.match(strip(undo), /update public\.member_notifications set kind = 'notice' where kind = 'site'/);
  assert.doesNotMatch(strip(undo), /delete from|drop table/i);
});

test("the Workspace inbox shows them and its badge counts them (unread member_notifications)", async () => {
  assert.match(await read("src/app/(member)/workspace/inbox/page.tsx"), /site: "NegosyoDepot"/);
  assert.match(await read("src/lib/member-shell-data.ts"), /from\("member_notifications"\)\.select\("id", \{ count: "exact", head: true \}\)\.eq\("user_id", user\.id\)\.is\("read_at", null\)/);
});

test("sign-in code is unchanged apart from the alerts switch", async () => {
  const sso = await read("src/lib/ecosystem-sso.ts");
  assert.doesNotMatch(sso, /site-alert|member_notifications/);
});
