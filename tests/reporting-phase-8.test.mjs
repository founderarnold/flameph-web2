// Workshop Pilot Phase 8: reporting and ecosystem promotion handoff (migration 0052).
// The database rules are tested on a local copy with supabase/tests/0052-database-tests.sql; this file checks the app
// side and the migration's safety rules.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const load = async (p, swap = {}) => {
  let src = await read(p);
  for (const [a, b] of Object.entries(swap)) src = src.replace(a, b);
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
};
const M = await load("src/lib/ad-metrics.ts");
const sponsorsJs = ts.transpileModule(await read("src/lib/sponsors.ts"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const sponsorsUrl = `data:text/javascript;base64,${Buffer.from(sponsorsJs).toString("base64")}`;
const P = await load("src/lib/promotion.ts", { '"@/lib/sponsors"': JSON.stringify(sponsorsUrl) });
const metricsJsUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(await read("src/lib/ad-metrics.ts"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64")}`;
const F = await load("src/lib/sponsor-feed.ts", { '"@/lib/ad-metrics"': JSON.stringify(metricsJsUrl) });
const sql = await read("supabase/migrations/0052_reports_promotion.sql");
const undo = await read("supabase/rollback/0052_reports_promotion_undo.sql");

test("each number is defined in plain words, with what is and is not counted", () => {
  for (const k of ["views", "clicks", "qr_scans", "click_rate", "scope", "privacy"]) assert.ok(M.METRIC_DEFINITIONS[k].length > 20, k);
  assert.match(M.METRIC_DEFINITIONS.views, /half on screen for at least 1 second/);
  assert.match(M.METRIC_DEFINITIONS.views, /once per card, place and day/);
  assert.match(M.METRIC_DEFINITIONS.privacy, /No names, emails, phone numbers, attendee lists, internet addresses or device IDs/);
  assert.match(M.METRIC_DEFINITIONS.privacy, /No promise of reach or sales/);
});

test("robots, link previews and checkers are never counted", () => {
  for (const ua of ["Googlebot/2.1", "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120.0",
    "WhatsApp/2.23.20.0", "curl/8.4.0", "", null, "Mozilla/5.0 (compatible; Lighthouse)"]) assert.equal(M.isRobot(ua), true, String(ua));
  assert.equal(M.isRobot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"), false);
});

test("only a view or click of a known card at a counted page place is read; the kiosk QR is not a page", () => {
  const c = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
  assert.deepEqual(M.readBeacon({ c, p: "chapter_locality", k: "view" }), { campaign: c, placement: "chapter_locality", kind: "view" });
  assert.equal(M.readBeacon({ c, p: "kiosk_qr", k: "view" }), null);
  assert.equal(M.readBeacon({ c, p: "chapter_locality", k: "qr_scan" }), null);
  assert.equal(M.readBeacon({ c: "not-a-uuid", p: "chapter_locality", k: "view" }), null);
  assert.equal(M.readBeacon({ c, p: "sidebar", k: "view" }), null);
  assert.equal(M.readBeacon("view"), null);
});

test("counts are accepted only from the same site", () => {
  assert.equal(M.sameSite("https://www.flameph.org", "www.flameph.org", "same-origin"), true);
  assert.equal(M.sameSite(null, "www.flameph.org", "same-origin"), true);
  assert.equal(M.sameSite("https://evil.test", "www.flameph.org", "cross-site"), false);
  assert.equal(M.sameSite("https://evil.test", "www.flameph.org", null), false);
  assert.equal(M.sameSite(null, "www.flameph.org", null), false);
});

test("the duplicate guard uses the Manila day and never stores the address (server code)", async () => {
  assert.equal(M.manilaDay(new Date("2026-12-14T16:30:00Z")), "2026-12-15");
  assert.equal(M.manilaDay(new Date("2026-12-14T15:59:00Z")), "2026-12-14");
  assert.equal(M.fingerprintInput("1.2.3.4#UA", "c", "p", "view", "2026-12-14"), "1.2.3.4#UA|c|p|view|2026-12-14");
  const server = await read("src/lib/ad-metrics-server.ts");
  assert.match(server, /createHmac\("sha256", key\)/);
  assert.doesNotMatch(server, /console\.|cookies\(|set-cookie/i);
  const route = await read("src/app/api/ads/m/route.ts");
  assert.match(route, /status: 204/);
  assert.doesNotMatch(route, /cookies\(|getUser|set-cookie/i);
  assert.match(await read("src/middleware.ts"), /if \(path === "\/api\/ads\/m"\) return response;/);
});

test("totals, click rate, date range and CSV safety", () => {
  const t = M.totalsByPlacement([{ placement: "b", views: 10, clicks: 1, qr_scans: 0 }, { placement: "a", views: 5, clicks: 0, qr_scans: 2 }, { placement: "b", views: 2, clicks: 1, qr_scans: 0 }]);
  assert.deepEqual(t.rows.map((r) => [r.placement, r.views, r.clicks]), [["a", 5, 0], ["b", 12, 2]]);
  assert.deepEqual(t.all, { placement: "all", views: 17, clicks: 2, qr_scans: 2 });
  assert.equal(M.clickRate(2, 17), "11.8%");
  assert.equal(M.clickRate(0, 0), "–");
  assert.deepEqual(M.reportRange(undefined, undefined, "2026-12-14"), { from: "2026-11-15", to: "2026-12-14" });
  assert.deepEqual(M.reportRange("2026-12-20", "2026-12-14"), { from: "2026-12-14", to: "2026-12-14" });
  assert.deepEqual(M.reportRange("2020-01-01", "2026-12-14"), { from: "2025-11-09", to: "2026-12-14" });
  assert.equal(M.csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(M.csvCell('a "b", c'), '"a ""b"", c"');
});

test("the checklist covers the four websites, Facebook, Negosyo TV and other channels; three states apart", () => {
  const labels = P.PROMO_GROUPS.map((g) => g.label);
  for (const l of ["FLAMEPH.org", "MarketplacePH.com", "NegosyoDepot.com", "ManagersPizza.com", "FLAME PH Facebook", "Negosyo TV on YouTube", "Other official channels"]) assert.ok(labels.includes(l), l);
  // Every offer channel belongs to exactly one group, and the database knows the same channel keys.
  for (const c of P.PROMO_CHANNELS) {
    assert.equal(P.PROMO_GROUPS.filter((g) => g.channels.includes(c)).length, 1, c);
    assert.match(sql, new RegExp(`'${c}'`), c);
  }
  assert.deepEqual(P.PROMO_STATUSES, ["promised", "scheduled", "delivered", "cancelled"]);
  assert.equal(P.promoNext({ status: "promised", owner_name: null, scheduled_for: null, content_approved_at: null }), "Needs owner, date, admin approval");
  assert.equal(P.promoNext({ status: "promised", owner_name: "Mika", scheduled_for: "2026-12-20", content_approved_at: "x" }), "Ready: mark Scheduled");
  assert.equal(P.promoChannelLabel("other", "FLAME PH TikTok"), "Other: FLAME PH TikTok");
  assert.equal(P.promoErrorKey("needs_evidence"), "needs_evidence");
});

test("the feed has public fields only, keeps the label, and an Advertisement never names an event", () => {
  const row = { campaign_id: "id1", kind: "paid_ad", label: "Advertisement", headline: "H", body: null, cta: "Go", destination_url: "https://x.test",
    image_path: "u/p.jpg", image_alt: null, business_name: "Biz", business_slug: "biz", business_category: "Food", business_city: "Imus", business_province: "Cavite",
    event_title: "Imus workshop", event_slug: "imus", event_starts_at: null, event_city: "Imus", placements: [], starts_at: null, ends_at: null, approved_at: null };
  const ad = F.toFeedItem(row, "https://www.flameph.org", (p) => (p ? `https://cdn/${p}` : null));
  assert.equal(ad.label, "Advertisement");
  assert.equal(ad.event, null);
  assert.equal(ad.business.page, "https://www.flameph.org/members/biz");
  assert.equal(ad.image_alt, "Biz");
  const sp = F.toFeedItem({ ...row, kind: "workshop_sponsor" }, "https://www.flameph.org", () => null);
  assert.equal(sp.label, "Workshop Sponsor");
  assert.equal(sp.event.page, "https://www.flameph.org/workshops/imus");
  assert.deepEqual(Object.keys(ad).sort(), ["business", "cta", "event", "headline", "id", "image", "image_alt", "label", "link", "body", "shared_at", "shows_until"].sort());
  assert.match(F.feedCsv([ad]), /^label,business,headline/);
  assert.match(F.FEED_NOTE, /An Advertisement is never a sponsor/);
});

test("feed route: empty while the switch is off, read only, CSV option", async () => {
  const r = await read("src/app/api/sponsors/feed/route.ts");
  assert.match(r, /if \(flags\.public_feed\)/);
  assert.match(r, /rpc\("ad_public_feed"\)/);
  assert.doesNotMatch(r, /export async function (POST|PUT|PATCH|DELETE)/);
  assert.doesNotMatch(r, /createAdminClient/);
});

test("kiosk QR route counts once and only redirects to the database's link or the public page", async () => {
  const r = await read("src/app/k/[id]/route.ts");
  assert.match(r, /rpc\("ad_kiosk_qr_target"/);
  assert.match(r, /recordMetric\(req\.headers, id\.toLowerCase\(\), "kiosk_qr", "qr_scan"\)/);
  assert.doesNotMatch(r, /searchParams/); // never redirects to an address from the link itself
});

test("cards carry their id for counting; empty slots still render nothing", async () => {
  const s = await read("src/components/sponsors/PlacementSlot.tsx");
  assert.match(s, /if \(cards\.length === 0\) return null;/);
  assert.match(s, /data-campaign=\{c\.campaign_id\}/);
  assert.match(s, /<SlotMetrics placement=\{placement\} \/>/);
  const c = await read("src/components/sponsors/SlotMetrics.tsx");
  assert.match(c, /intersectionRatio >= 0\.5/);
  assert.match(c, /1000/);
  assert.match(c, /credentials: "omit"/);
  assert.doesNotMatch(c, /localStorage|document\.cookie|preventDefault/);
});

test("nothing is ever posted automatically", async () => {
  const files = ["src/app/admin/sponsors/promotion/actions.ts", "src/app/admin/sponsors/promotion/page.tsx", "src/lib/promotion.ts", "src/app/api/sponsors/feed/route.ts"];
  for (const f of files) assert.doesNotMatch(await read(f), /graph\.facebook|googleapis\.com\/youtube|fetch\(\s*["'`]https/i, f);
  assert.match(await read("src/app/admin/sponsors/promotion/page.tsx"), /This website never posts anything\./);
});

test("migration 0052: additive, RLS on new tables, functions only, switches untouched", () => {
  assert.doesNotMatch(sql, /\bdrop table\b|\bdelete from public\.(?!ad_metric_seen)|\btruncate\b|alter table [^;]* drop column/i);
  assert.doesNotMatch(sql, /update public\.settings|insert into public\.settings/);
  for (const t of ["promo_deliverables", "promo_deliverable_history"]) {
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), t);
    assert.match(sql, new RegExp(`revoke all on public\\.${t} from anon, authenticated`), t);
  }
  assert.match(sql, /grant execute on function public\.ad_metric_record\(uuid, text, text, text\) to service_role;/);
  assert.match(sql, /revoke all on function public\.ad_kiosk_qr_target\(uuid\) from public, anon, authenticated;/);
  assert.match(sql, /check \(status <> 'delivered' or \(delivered_on is not null and evidence_url is not null\)\)/);
  assert.match(sql, /where public\.sponsor_flag\('public_feed'\)/);
  // The undo keeps every row.
  assert.doesNotMatch(undo, /drop table|drop column|delete from|truncate/i);
});
