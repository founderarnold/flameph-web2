// Workshop Pilot Phase 6: shared campaign builder for Workshop Sponsor and Paid Advertisement.
// The database rules are tested on a local copy with supabase/tests/0050-database-tests.sql (94 checks); this file
// checks the app side and the migration's safety rules.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const load = async (p) => {
  const js = ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
};
const C = await load("src/lib/campaigns.ts");
const sql = await read("supabase/migrations/0050_campaign_builder.sql");
const undo = await read("supabase/rollback/0050_campaign_builder_undo.sql");
const card = await read("src/components/sponsors/CampaignCard.tsx");
const builder = await read("src/components/sponsors/CampaignBuilder.tsx");

const form = (values) => {
  const get = (k) => (Array.isArray(values[k]) ? values[k][0] : values[k]) ?? "";
  const getAll = (k) => (Array.isArray(values[k]) ? values[k] : values[k] ? [values[k]] : []);
  return C.campaignInputFromForm(get, getAll);
};
const BASE = { kind: "paid_ad", business_id: "22222222-0000-0000-0000-000000000001", package: "ad_local", source: "listing:", headline: "Try our cold brew",
  cta: "View products", destination_url: "https://www.flameph.org/members/cavite-coffee" };

test("the migration is additive: no table or column is dropped, no row is deleted or changed", () => {
  const body = sql.replace(/--.*$/gm, "");
  assert.doesNotMatch(body, /\bdrop\s+(table|column)\b/i);
  assert.doesNotMatch(body, /\balter\s+table[^;]*\bdrop\b/i);
  assert.doesNotMatch(body, /\btruncate\b/i);
  // Deletes only of a campaign's own placement rows while its owner re-saves it, and nothing else.
  for (const m of body.matchAll(/delete\s+from\s+([\w.]+)/gi)) assert.equal(m[1], "public.ad_campaign_placements");
  assert.doesNotMatch(body, /update\s+public\.(businesses|profiles|events|sponsor_applications|sponsor_offers|member_minisites|business_products)\b/i);
});

test("every new table has row level security, and visitors can only call the card function", () => {
  for (const t of ["ad_packages", "ad_campaign_history"]) assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`));
  const anonGrants = [...sql.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to ([^;]+);/g)].filter((m) => /\banon\b/.test(m[2])).map((m) => m[1]);
  assert.deepEqual(anonGrants.sort(), ["ad_cards", "campaign_cards"]);
  assert.match(sql, /revoke all on function public\.ad_campaign_problems\(uuid\) from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.campaign_health_sweep\(\) to service_role;/);
});

test("paid campaigns can never acquire sponsor status", () => {
  assert.match(sql, /if new\.kind is distinct from old\.kind then raise exception 'kind_locked'/);
  assert.match(sql, /array\['event_meet_sponsors', 'home_sponsor_spotlight', 'kiosk_qr'\]/);
  assert.match(sql, /check \(rotation_policy <> 'pinned' or kind = 'workshop_sponsor'\)/);
  assert.match(sql, /check \(kind = 'workshop_sponsor' or not \(placements && public\.ad_sponsor_only_placements\(\)\)\)/);
  assert.deepEqual(C.SPONSOR_ONLY.sort(), ["event_meet_sponsors", "home_sponsor_spotlight", "kiosk_qr"]);
  // The label always comes from the type, never from the owner's words.
  assert.match(sql, /case h\.kind when 'workshop_sponsor' then 'Workshop Sponsor' else 'Advertisement' end/);
});

test("the same checks run at review, approval, serving and in the hourly sweep", async () => {
  assert.match(sql, /pr := array_remove\(public\.ad_campaign_problems\(p_campaign\), 'package_missing'\);/); // submit
  assert.ok((sql.match(/pr := public\.ad_campaign_problems\(p_campaign\);/g) ?? []).length >= 2); // resume + approve
  assert.match(sql, /good as \(select h\.\* from hits h where cardinality\(public\.ad_campaign_problems\(h\.id\)\) = 0\)/); // serving
  assert.match(sql, /pr := public\.ad_campaign_problems\(r\.id\);/); // sweep
  for (const p of ["business_not_public", "source_unpublished", "image_not_public", "destination_not_allowed", "outside_pilot", "event_unpublished",
    "placement_not_in_package", "placement_not_in_offer", "not_a_confirmed_sponsor", "ended"]) {
    assert.match(sql, new RegExp(`'${p}'::text`), p);
    assert.ok(C.CAMPAIGN_ERRORS[p], `plain words for ${p}`);
  }
  assert.match(await read("src/app/api/cron/workshops/route.ts"), /runCampaignSweep\(\)/);
});

test("nothing is copied or typed in: pictures and links come only from the business's own public listing", () => {
  assert.match(sql, /coalesce\(x\.field_visibility->>'links', 'public'\) = 'public' as links_ok/);
  assert.match(sql, /coalesce\(x\.field_visibility->>'products', 'public'\) = 'public' as products_ok/);
  assert.match(sql, /join public\.member_minisites m on m\.owner_id = b\.owner_id and m\.published/);
  // Builder offers choices only (no free text box for a picture address or a link).
  assert.doesNotMatch(builder, /name="destination_url"[^>]*type="url"/);
  assert.match(builder, /<select name="destination_url"/);
  assert.match(builder, /type="radio" name="image_path"/);
  // No contact details anywhere in the card.
  for (const f of ["contact_phone", "contact_email", "contact_messenger", "contact_viber"]) assert.doesNotMatch(card, new RegExp(f));
});

test("the card: visible label, fixed picture space, alt text, no autoplay or pop-ups, safe outside links", () => {
  assert.match(card, /\{card\.label\}/);
  assert.match(card, /aspect-\[16\/9\]/);
  assert.match(card, /alt=\{card\.image_alt \|\| card\.business_name\}/);
  assert.doesNotMatch(card, /autoPlay|<video|dialog|position:\s*fixed|sticky/);
  assert.match(card, /rel: "noopener sponsored"/);
  assert.match(card, /opens in a new tab/);
});

test("form reader: areas become one placement row each; event-only places carry no area", () => {
  const r = form({ ...BASE, placement: ["chapter_locality", "events_list_block"], area: ["city:0402109000", "province:0403400000", "bogus", "city:12"] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.input.placements, [
    { placement: "chapter_locality", city_code: "0402109000", category: null }, { placement: "chapter_locality", province_code: "0403400000", category: null },
    { placement: "events_list_block", city_code: "0402109000", category: null }, { placement: "events_list_block", province_code: "0403400000", category: null },
  ]);
  const s = form({ ...BASE, kind: "workshop_sponsor", application_id: "33333333-0000-0000-0000-000000000001", placement: ["event_meet_sponsors"], area: ["city:0402109000"] });
  assert.deepEqual(s.input.placements, [{ placement: "event_meet_sponsors", category: null }]);
  assert.equal(s.input.package, null);
  assert.equal(form({ ...BASE, placement: ["nonsense"] }).input.placements.length, 0);
});

test("form reader: dates are whole days in Manila time; bad input is refused", () => {
  const r = form({ ...BASE, placement: "chapter_locality", starts: "2027-01-10", ends: "2027-01-31" });
  assert.equal(r.input.starts_at, "2027-01-09T16:00:00.000Z");
  assert.equal(r.input.ends_at, "2027-01-31T15:59:00.000Z");
  assert.equal(form({ ...BASE, starts: "10/01/2027" }).ok, false);
  assert.equal(form({ ...BASE, business_id: "not-a-uuid" }).ok, false);
  assert.equal(form({ ...BASE, kind: "sponsor" }).ok, false);
  assert.equal(C.toManilaDay("2027-01-09T16:00:00.000Z"), "2027-01-10");
  assert.equal(form({ ...BASE, source: "product:44444444-0000-0000-0000-000000000001" }).input.source_ref, "44444444-0000-0000-0000-000000000001");
  assert.equal(form({ ...BASE, source: "listing:anything" }).input.source_ref, null);
});

test("sponsor places and dates come from the accepted offer", () => {
  const s = { application_id: "a", business_id: "b", kind: "event", status: "confirmed", tier: "featured", package: "sponsor_featured", event_id: "e", event_title: "Imus",
    event_starts_at: null, city_code: "0402109000",
    deliverables: [{ channel: "event_meet_sponsors", starts: "2027-01-01", ends: "2027-01-31" }, { channel: "home_sponsor_spotlight", starts: "2027-01-05", ends: "2027-01-20" },
      { channel: "facebook", what: "1 post" }, { channel: "kiosk" }] };
  const pkg = { key: "sponsor_featured", placements: ["event_meet_sponsors", "chapter_locality", "home_sponsor_spotlight", "events_list_block", "kiosk_qr"] };
  assert.deepEqual(C.sponsorPlacements(s, pkg).sort(), ["event_meet_sponsors", "home_sponsor_spotlight", "kiosk_qr"]);
  assert.deepEqual(C.sponsorPlacements({ ...s, event_id: null }, pkg), ["home_sponsor_spotlight"]);
  assert.deepEqual(C.offerWindow(s, ["event_meet_sponsors", "home_sponsor_spotlight"]), { starts: "2027-01-05", ends: "2027-01-20" });
  assert.deepEqual(C.offerWindow(s, ["kiosk_qr"]), { starts: null, ends: null });
});

test("refusals are in plain words, and unknown ones fall back safely", () => {
  assert.equal(C.campaignErrorKey('new row ... "destination_not_allowed"'), "destination_not_allowed");
  assert.equal(C.campaignErrorKey("placement_not_in_offer"), "placement_not_in_offer");
  assert.equal(C.campaignErrorKey("something odd"), "bad_input");
  assert.equal(C.campaignError("nope"), "Something went wrong. Please try again.");
  assert.equal(C.isOwnSite("https://www.flameph.org/members/x"), true);
  assert.equal(C.isOwnSite("https://cavitecoffee.test"), false);
});

test("switch off: no new links appear and the builder refuses", async () => {
  assert.match(await read("src/app/get-involved/sponsor-event/page.tsx"), /\{flags\.campaigns && mine\.some/);
  assert.match(await read("src/app/get-involved/sponsor-event/applications/[app_id]/page.tsx"), /sponsorFlags\(\(await getSettings\(\)\)\.sponsor_pilot\)\.campaigns/);
  assert.match(await read("src/app/account/campaigns/new/page.tsx"), /if \(!flags\.campaigns \|\| !opts\?\.on\) return stop/);
  assert.match(sql, /if not public\.sponsor_flag\('campaigns'\) then raise exception 'campaigns_off'/);
  // No header, footer or menu file is touched by this phase.
  for (const f of ["src/lib/nav.ts", "src/lib/mobile-menu.ts", "src/lib/member-nav.ts"]) {
    assert.doesNotMatch(await read(f), /account\/campaigns/, f);
  }
  // More lists it only under "not listed" (with the reason), never as a visible menu item.
  const more = JSON.parse(await read("src/content/more.json"));
  assert.ok(more.notListed["/account/campaigns"]);
  delete more.notListed;
  assert.doesNotMatch(JSON.stringify(more), /account\/campaigns/);
});

test("undo gives back the 0046 functions and keeps campaign data", () => {
  assert.match(undo, /grant execute on function public\.ad_campaign_save\(/);
  assert.doesNotMatch(undo.replace(/--.*$/gm, ""), /drop table if exists public\.ad_campaigns\b/);
  assert.doesNotMatch(undo.replace(/--.*$/gm, ""), /drop column/);
});

test("Account page links to My campaigns only while the campaign builder switch is on", async () => {
  const page = await read("src/app/account/page.tsx");
  assert.match(page, /const campaignsOn = sponsorFlags\(\(await getSettings\(\)\)\.sponsor_pilot\)\.campaigns;/);
  assert.match(page, /\{campaignsOn && <Link href="\/account\/campaigns"[^>]*>My campaigns<\/Link>\}/);
});

test("Account page shows a My campaigns box near the top while the switch is on", async () => {
  const page = await read("src/app/account/page.tsx");
  const box = page.indexOf('aria-labelledby="my-campaigns"');
  assert.ok(box > 0 && box < page.indexOf('aria-labelledby="first-steps"'), "box sits above Your first steps");
  assert.match(page, /\{campaignsOn && \(\s*<section[^>]*aria-labelledby="my-campaigns"/);
});
