// 0063: Share and earn. The database rules are tested on a local copy with supabase/tests/0063-database-tests.sql; this
// file checks the shared rules and words, the endpoints' safety, the points-only rule and the migration.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = async (p) => toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const S = await import(await js("src/lib/share-earn.ts"));
const sql = await read("supabase/migrations/0063_share_and_earn.sql");
const undo = await read("supabase/rollback/0063_share_and_earn_undo.sql");
const strip = (s) => s.replace(/--.*$/gm, "");

const FILES = [
  "src/lib/share-earn.ts", "src/app/account/rewards/share/page.tsx", "src/app/account/rewards/share/[id]/page.tsx",
  "src/app/account/rewards/sponsor/page.tsx", "src/components/points/ShareEarnButton.tsx", "src/app/s/[token]/open/page.tsx",
  "src/app/admin/share-earn/page.tsx", "src/app/api/ecosystem/share-earn/route.ts", "src/app/api/cron/share-earn/route.ts",
];

const good = { business_id: "00000000-0000-4000-8000-000000000001", site: "marketplaceph", title: "Pizza Negosyo Package", blurb: "A real package you can start this month.", dest_url: "https://www.marketplaceph.com/listing/abc", visit_points: "2", sale_points: "50", allocation: "1000" };

test("a good campaign passes; the checks match the database", () => {
  const c = S.cleanCampaign(good, 5000);
  assert.equal(c.ok, true);
  assert.deepEqual(c.value, { ...good, visit_points: 2, sale_points: 50, allocation: 1000 });
  assert.equal(S.cleanCampaign({ ...good, allocation: "6000" }, 5000).problem, "allocation", "not more than is left this month");
  assert.equal(S.cleanCampaign({ ...good, allocation: "5" }, 5000).problem, "allocation");
  assert.equal(S.cleanCampaign({ ...good, dest_url: "https://evil.example/x" }, 5000).problem, "url", "link must be on the chosen site");
  assert.equal(S.cleanCampaign({ ...good, dest_url: "http://www.marketplaceph.com/x" }, 5000).problem, "url");
  assert.equal(S.cleanCampaign({ ...good, visit_points: "9" }, 5000).problem, "visit");
  assert.equal(S.cleanCampaign({ ...good, sale_points: "2" }, 5000).problem, "sale", "a sale gives more than a visit");
  assert.equal(S.cleanCampaign({ ...good, visit_points: "0", sale_points: "0" }, 5000).problem, "reward");
  const nd = S.cleanCampaign({ ...good, site: "negosyodepot", dest_url: "https://www.negosyodepot.com/#/franchise", sale_points: "50" }, 5000);
  assert.equal(nd.ok && nd.value.sale_points, 0, "sale points only on MarketplacePH");
  const body = strip(sql);
  assert.match(body, new RegExp(`visit_points between 0 and ${S.VISIT_POINTS_MAX}`));
  assert.match(body, new RegExp(`sale_points between 0 and ${S.SALE_POINTS_MAX}`));
  assert.match(body, new RegExp(`allocation between ${S.ALLOCATION_MIN} and`));
  for (const [t, n] of Object.entries(S.SHARE_DEFAULTS.allowance)) assert.match(body, new RegExp(`'${t}', ${n}\\b`), t);
});

test("settings are read safely, with the plan's defaults", () => {
  assert.deepEqual(S.shareConf(null), { ...S.SHARE_DEFAULTS, on: false });
  const c = S.shareConf({ on: true, allowance: { pro: 20000, neo: -1 }, daily_campaigns: 999 });
  assert.equal(c.on, true);
  assert.equal(c.allowance.pro, 20000);
  assert.equal(c.allowance.neo, 5000, "bad values fall back");
  assert.equal(c.daily_campaigns, 5);
  assert.deepEqual(S.PAYING_TIERS, ["starter", "micro", "neo", "pro", "champion"]);
});

test("honest share text: what, where, and a points disclosure; never money", () => {
  const m = S.shareMessage({ title: "Pizza Package", business: "Manager's Pizza", blurb: "Start this month.", site: "managerspizza" }, "https://www.flameph.org/s/abcdefghij");
  assert.match(m, /Pizza Package ng Manager's Pizza sa Manager's Pizza/);
  assert.match(m, /Maaari akong makakuha ng FLAME PH points/);
  assert.match(m, /Hindi ito pera/);
  assert.match(m, /https:\/\/www\.flameph\.org\/s\/abcdefghij$/);
});

test("the phone's share menu gets the link once: beside the text, not inside it", async () => {
  assert.doesNotMatch(S.shareMessage({ title: "Pizza Package", business: "Manager's Pizza", blurb: "Start this month.", site: "managerspizza" }), /https?:|undefined/);
  assert.match(await read("src/components/share/ShareSheet.tsx"), /navigator\.share\(text \? \{ title, text, url \} : \{ title, url \}\)/);
  const caps = S.shareCaptions({ title: "Pizza Package", business: "Manager's Pizza", blurb: "Start this month.", site: "managerspizza" });
  assert.deepEqual(caps.map((c) => c.lang), ["tl", "en"]);
  for (const c of caps) { assert.match(c.text, /FLAME PH points/); assert.match(c.text, /Hindi ito pera|Points are not money/); assert.doesNotMatch(c.text, /https?:/); }
});

test("reserved, not broken: pending rewards say when they are ready", () => {
  assert.match(S.pendingLine({ event_type: "share_visit", ready_at: "2026-12-29T02:00:00Z" }), /^Nakareserba para sa iyo\. Magagamit sa 29 Dec\.$/);
  assert.match(S.pendingLine({ event_type: "share_sale", ready_at: "2026-12-29T02:00:00Z" }), /kung hindi ibinalik ang order/);
  assert.equal(S.STATUS_LABEL.counted, "Bayad na, kumpirmado");
});

test("big numbers stay readable; weeks start Monday in Manila", () => {
  assert.equal(S.pts(123456), "123,456");
  assert.equal(S.pts(-4), "0");
  assert.equal(S.manilaWeek(new Date("2026-12-27T16:30:00Z")), "2026-12-28", "Sunday 16:30 UTC is already Monday in Manila");
  assert.equal(S.manilaWeek(new Date("2026-12-23T03:00:00Z")), "2026-12-21");
});

test("links: 10-letter codes, MarketplacePH gets the code for sales", () => {
  assert.equal(S.isToken("abcDEF2345"), true);
  assert.equal(S.isToken("abc"), false);
  assert.equal(S.isToken("abcdefghi/"), false);
  assert.equal(S.destinationFor("https://www.marketplaceph.com/listing/1", "marketplaceph", "abcdefghij"), "https://www.marketplaceph.com/listing/1?fse=abcdefghij");
  assert.equal(S.destinationFor("https://www.negosyodepot.com/#/x", "negosyodepot", "abcdefghij"), "https://www.negosyodepot.com/#/x");
});

test("points only: no peso values or cash words anywhere in Share and earn", async () => {
  for (const f of FILES) {
    const src = (await read(f)).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
    assert.doesNotMatch(src, /₱|PHP\s?\d|\bpesos?\b/i, f);
  }
});

test("mobile first: one column on phones, two from 600px, side by side sponsor view only from 1024px, big buttons", async () => {
  const list = await read("src/app/account/rewards/share/page.tsx");
  assert.match(list, /grid gap-3 min-\[600px\]:grid-cols-2 xl:grid-cols-3/);
  const sponsor = await read("src/app/account/rewards/sponsor/page.tsx");
  assert.match(sponsor, /lg:grid-cols-\[minmax\(0,1fr\)_380px\]/);
  assert.doesNotMatch(sponsor, /(?<!lg:)grid-cols-\[minmax/);
  const btn = await read("src/components/points/ShareEarnButton.tsx");
  assert.match(btn, /fixed inset-x-0 bottom-\[var\(--bottom-bar\)\]/, "sticky share button above the phone tabs");
  assert.match(btn, /min-h-12/);
  for (const f of FILES.filter((x) => x.endsWith(".tsx"))) assert.doesNotMatch(await read(f), /min-h-(?:[1-9]|10)\b/, `${f}: tap targets at least 44px`);
  assert.match(sponsor, /See the breakdown/);
  assert.match(sponsor, /Points you can still give this month/);
});

test("the share link records a visit only for a signed-in member, and never shows who", async () => {
  const route = await read("src/app/s/[token]/route.ts");
  assert.match(route, /auth\.getUser\(\)/);
  assert.match(route, /rpc\("share_visit", \{ p_token: token, p_visitor: user\.id/);
  assert.match(route, /\/s\/\$\{token\}\/open/);
  assert.match(route, /referrer-policy/);
  const open = await read("src/app/s/[token]/open/page.tsx");
  assert.match(open, />Tingnan na lang</);
  assert.doesNotMatch(open, /member_id|sponsor_id|full_name/);
});

test("sale endpoint: signed single-use call, MarketplacePH only, database decides", async () => {
  const r = await read("src/app/api/ecosystem/share-sales/route.ts");
  assert.match(r, /readSiteCall\(admin, req, "share-sale"\)/);
  assert.match(r, /SALE_SOURCES = \["marketplaceph"\]/);
  assert.match(r, /rpc\("share_sale"/);
  assert.match(r, /rpc\("share_void"/);
  assert.match(r, /checkRateLimit/);
  const offers = await read("src/app/api/ecosystem/share-earn/route.ts");
  assert.doesNotMatch(offers, /sponsor_id|member_id/);
  assert.match(await read("src/middleware.ts"), /path === "\/api\/ecosystem\/share-earn"/);
});

test("one balance: pending rows are never counted; the browser never writes points", async () => {
  const body = strip(sql);
  assert.match(body, /status in \('counted', 'capped', 'voided', 'pending'\)/);
  assert.doesNotMatch(body, /create or replace function public\.member_points/);
  assert.match(body, /revoke insert, update, delete on public\.share_campaigns from anon, authenticated/);
  assert.match(body, /revoke all on public\.share_visits from anon, authenticated/);
  assert.match(body, /grant execute on function public\.share_allowance\(uuid\)[\s\S]*to service_role;/);
  assert.doesNotMatch(body, /grant execute on function public\.share_(visit|sale|link|release|void)[^;]*to (anon|authenticated)/);
  assert.match(body, /'on', false/, "switch starts OFF");
  const actions = await read("src/app/account/share-actions.ts");
  assert.match(actions, /requireUser/);
  assert.match((await read("vercel.json")), /\/api\/cron\/share-earn/);
});

test("undo turns it off and keeps every row", () => {
  assert.match(undo, /'\{"on": false\}'/);
  assert.doesNotMatch(strip(undo), /drop table|delete from|truncate/i);
  for (const f of ["share_visit", "share_sale", "share_link", "share_release", "share_campaign_create"]) assert.match(undo, new RegExp(`drop function if exists public\\.${f}\\(`), f);
});
