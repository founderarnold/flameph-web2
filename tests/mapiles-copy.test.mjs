import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const load = async (path) => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(await read(path), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64")}`);
const M = await load("src/lib/mapiles-link.ts");
const P = await load("src/lib/properties.ts");

const URL_ = "https://mapiles.ai/properties/sample-home";
const TODAY = "2026-12-29";
const TYPES = ["Commercial space", "Commercial lot", "Office", "Warehouse", "Commissary", "Production facility", "Raw land", "Residential property", "Agricultural property", "Investment property", "Micro-fulfillment location", "Other"];
const TOWNS = { Pampanga: ["Angeles City", "Mabalacat City", "Magalang", "Minalin"] };
const places = { province: (v) => (TOWNS[v] ? v : null), city: (p, c) => TOWNS[p]?.find((t) => t.toLowerCase().replace(" city", "") === c.toLowerCase().replace(" city", "")) ?? null, towns: (p) => TOWNS[p] ?? [] };

// The same page structure as mapiles.ai on 29 Dec 2026, with made-up content.
const page = ({ title = "Sample Home &amp; Garden", price = "₱ 7,500,000.00", photos = 2, desc = "Lovely home<br />\nnear the market", sample = "TCP: 7,500,000<br />", hi = ["L.A 120.00 sqm", "F.A 1,140.50 sqm", "Bedrooms 3", "Baths 2", "Garage 1"], details = {} } = {}) => `<html><head><title>x</title></head><body>
<h1 class="property-t">${title}</h1><div class="property-price-badge">
  <span>${price}</span> </div>
<img id="mainPhoto" src="/uploads/photos/main_1.jpeg" class="main-photo">
<div class="gallery-filmstrip" id="galleryFilmstrip">${Array.from({ length: photos }, (_, i) => `<button><img
   src="${i % 2 ? "https://mapilesai.b-cdn.net" : ""}/uploads/photos/main_${i + 1}.jpeg"
   class="gallery-thumb" loading="lazy"></button>`).join("")}</div>
${hi.map((x) => `<div class="property-highlight-label">${x}</div>`).join("")}
<h2 class="">Description</h2>
<p>${desc}</p><hr>
<!-- Sample Computation --><h2 class="mt-4">Sample Computation</h2><div class="card-body"><div>${sample}</div></div>
<!-- Property Details --><h2 class="mt-4">Property Details</h2>
${Object.entries({ "Property Type": "House and Lot", "Offer Type": "For Sale", "Sale Type": "Brokerage", Province: "Pampanga", "City / Town": "Angeles City", Location: "Capaya, Angeles, Central Luzon, 2009, Philippines", ...details }).filter(([, v]) => v).map(([k, v]) => `<div><span class="fw-semibold">${k}:</span> ${v}</div>`).join("\n")}
<h3>Related Properties</h3><img src="/uploads/photos/other.jpeg" class="card-img"></body></html>`;
const draft = (o) => M.mapilesDraft(M.readMapiles(page(o)), URL_, places, TODAY);

test("finds the property link in what people paste, and refuses every other address", () => {
  for (const t of [URL_, " https://www.mapiles.ai/properties/Sample-Home/ ", "mapiles.ai/properties/sample-home", "Look: https://mapiles.ai/properties/sample-home?ref=abc&x=1 nice!", "http://mapiles.ai/properties/sample-home#photos"]) assert.equal(M.mapilesLink(t), URL_, t);
  for (const t of ["", "https://mapiles.ai/", "https://mapiles.ai/properties/", "https://mapiles.ai/properties/brokerage/", "https://mapiles.ai/for-sale/lot/cavite/", "https://evil.com/mapiles.ai/properties/sample-home", "https://mapiles.ai.evil.com/properties/sample-home",
    "https://mapiles.ai@evil.com/properties/sample-home", "https://xmapiles.ai/properties/sample-home", "https://mapiles.ai/properties/../private/x", "https://mapiles.ai/properties/a%2f..%2fprivate"]) assert.equal(M.mapilesLink(t), null, t);
});

test("reads the details and the photos of that property only", () => {
  const f = M.readMapiles(page());
  assert.equal(f.title, "Sample Home & Garden");
  assert.equal(f.price, 7500000);
  assert.deepEqual(f.photos, ["https://mapiles.ai/uploads/photos/main_1.jpeg", "https://mapilesai.b-cdn.net/uploads/photos/main_2.jpeg"]);
  assert.equal(f.details["City / Town"], "Angeles City");
  assert.equal(f.description, "Lovely home\nnear the market");
  assert.equal(M.readMapiles("<div class='alert'>Property not found.</div>"), null);
});

test("with no photo strip it uses the main photo, and never more than 8", () => {
  assert.deepEqual(M.readMapiles(page({ photos: 0 })).photos, ["https://mapiles.ai/uploads/photos/main_1.jpeg"]);
  assert.equal(M.readMapiles(page({ photos: 12 })).photos.length, 8);
});

test("photos come only from Mapiles' own photo folders", () => {
  for (const u of ["https://mapiles.ai/uploads/photos/a.jpeg", "https://mapilesai.b-cdn.net/uploads/photos/a_b-1.PNG", "https://mapiles.ai/uploads/photos/photo_6.jfif"]) assert.equal(M.mapilesPhoto(u), u);
  for (const u of ["http://169.254.169.254/uploads/photos/a.jpg", "https://evil.com/uploads/photos/a.jpg", "https://mapiles.ai/private/a.jpg", "https://mapiles.ai/uploads/photos/../../private/a.jpg", "https://mapiles.ai:8443/uploads/photos/a.jpg", "data:image/png;base64,xx"]) assert.equal(M.mapilesPhoto(u), null, u);
});

test("fills in a draft the admin form accepts", () => {
  const d = draft();
  assert.equal(d.problem, undefined);
  const c = P.cleanProperty(d.raw, TYPES, TODAY);
  assert.ok(c.ok);
  assert.deepEqual([c.value.title, c.value.property_type, c.value.offer, c.value.price, c.value.price_on], ["Sample Home & Garden", "Residential property", "sale", 7500000, TODAY]);
  assert.deepEqual([c.value.province, c.value.city, c.value.lot_sqm, c.value.floor_sqm], ["Pampanga", "Angeles City", 120, 1140.5]);
  assert.match(c.value.description, /Lovely home\nnear the market[\s\S]*Bedrooms: 3[\s\S]*Bathrooms: 2/);
  assert.equal(c.value.facts.access, "Garage for 1");
  assert.equal(c.value.checked_on, null, "a person must confirm the property is still available");
  assert.equal(c.value.area, null, "the exact address is not copied");
  assert.deepEqual(d.notes, []);
});

test("kinds of property are matched, and unsure ones are flagged", () => {
  const kind = (t, title) => draft({ title: title ?? "Sample title", details: { "Property Type": t } }).raw.property_type;
  assert.deepEqual(["Townhouse", "Condominium", "Commercial", "Commercial Property", "Warehouse", "Office", "Lot"].map((t) => kind(t)), ["Residential property", "Residential property", "Commercial space", "Commercial space", "Warehouse", "Office", "Residential property"]);
  assert.equal(kind("Rawland"), "Raw land");
  assert.equal(kind("Rawland", "Farm lot for sale"), "Agricultural property");
  assert.equal(kind("Lot", "Commercial lot near NLEX"), "Commercial lot");
  const odd = draft({ details: { "Property Type": "Island" } });
  assert.equal(odd.raw.property_type, "Other");
  assert.match(odd.notes.join(" "), /kind of property/);
});

test("a sold property, or a page without a place, is refused", () => {
  assert.equal(draft({ details: { "Offer Type": "Sold" } }).problem, "mapiles_sold");
  assert.equal(draft({ details: { Province: "" } }).problem, "mapiles_incomplete");
  assert.equal(draft({ title: "Hey" }).problem, "mapiles_incomplete");
  assert.equal(draft({ details: { "Offer Type": "" } }).problem, "mapiles_incomplete");
});

test("prices that do not agree on the page are flagged", () => {
  assert.match(draft({ sample: "Selling Price: ₱8,059,500.00" }).notes.join(" "), /8,059,500/);
  assert.match(draft({ desc: "Price: ₱14,000,000" }).notes.join(" "), /14,000,000/);
  assert.deepEqual(draft({ desc: "Selling Price: P7.5M<br>Price: ₱1,500/sqm" }).notes, []);
});

test("a rental with a selling price has its price left empty", () => {
  const d = draft({ details: { "Offer Type": "For Rent" } });
  assert.equal(d.raw.offer, "lease");
  assert.equal(d.raw.price, "");
  assert.match(d.notes.join(" "), /price/i);
  // A house for ₱960,592 a month and a lot for ₱2,500 are both on mapiles.ai: a person checks them first.
  for (const o of [{ price: "₱ 960,592.00", sample: "", details: { "Offer Type": "For Rent", "Property Type": "Townhouse" } }, { price: "₱ 2,500.00", sample: "" }]) { const x = draft(o); assert.equal(x.raw.price, ""); assert.equal(x.check, true); }
  assert.equal(draft({ price: "₱ 25,000.00", sample: "", details: { "Offer Type": "For Rent" } }).raw.price, "25000");
});

test("two different towns on the page are flagged", () => {
  assert.match(draft({ details: { "City / Town": "Mabalacat City", Location: "Purok 1, Magalang, Pampanga, Philippines" } }).notes.join(" "), /Mabalacat City.*Magalang/);
  const far = draft({ details: { "City / Town": "Somewhere" } });
  assert.equal(far.raw.city, "Somewhere");
  assert.match(far.notes.join(" "), /city/);
});

test("phone numbers, emails, links and lot numbers are left out", () => {
  const d = draft({ desc: "Nice home<br>Blk 3 Lot 25<br>For inquiries: 0906-801-1723<br>me@example.com<br>see https://x.com/a<br>Clean title" });
  assert.match(d.raw.description, /^Nice home\nClean title/);
  assert.doesNotMatch(d.raw.description, /0906|example\.com|x\.com|Blk/);
  assert.match(d.notes.join(" "), /left out/);
});

test("pre-selling asks for the License to Sell", () => {
  const d = draft({ details: { "Sale Type": "Pre-selling" } });
  assert.match(d.notes.join(" "), /License to Sell/);
  assert.equal(draft({ details: { "Sale Type": "Ready For Occupancy" } }).raw.fact_available, "Ready for occupancy");
});

test("the office note keeps the source link and fits the database", () => {
  const n = M.mapilesNote(URL_, TODAY, Array(40).fill("Something long to check on this page, please."));
  assert.match(n, /Copied from https:\/\/mapiles\.ai\/properties\/sample-home on 2026-12-29/);
  assert.ok(n.length <= 1000);
});

const F = await load("src/lib/mapiles-fetch.ts");
const reply = (body, type = "text/html; charset=UTF-8", status = 200, headers = {}) => new Response(body, { status, headers: { "content-type": type, ...headers } });

test("fetching stops at the size limit, the wrong kind of file, a redirect, or an error", async () => {
  const get = (r) => F.fetchLimited(URL_, { max: 1000, type: /^text\/html/, ms: 1000 }, async (u, init) => { assert.equal(u, URL_); assert.equal(init.redirect, "manual"); assert.equal(init.headers, undefined); return r; });
  assert.equal(new TextDecoder().decode(await get(reply("ok"))), "ok");
  assert.equal(await get(reply("x".repeat(1001))), null);
  assert.equal(await get(reply("ok", "text/html", 200, { "content-length": "5000" })), null);
  assert.equal(await get(reply("ok", "image/png")), null);
  assert.equal(await get(reply(null, "text/html", 302, { location: "http://169.254.169.254/" })), null);
  assert.equal(await get(reply("no", "text/html", 500)), null);
  assert.equal(await F.fetchLimited(URL_, { max: 10, type: /x/, ms: 10 }, async () => { throw new Error("down"); }), null);
});

test("the permission to copy is kept with the broker details and never opens the properties by itself", () => {
  const p = P.readPartner({ copy_by: "Sample Person", copy_on: TODAY });
  assert.equal(P.copyAllowed(p), true);
  assert.equal(P.partnerReady(p, TODAY), false);
  assert.equal(P.copyAllowed(P.readPartner({ copy_by: "", copy_on: TODAY })), false);
  assert.equal(P.copyAllowed(P.readPartner(null)), false);
});

test("the MarketplacePH text says who handles the property and links back, within the limit there", () => {
  const p = { code: "RE-0007", title: "Sample", property_type: "Office", offer: "lease", price: 25000, price_on: TODAY, province: "Pampanga", city: "Angeles City", area: null, floor_sqm: 48, lot_sqm: null, description: "x".repeat(4000), facts: { move_in: "2 months deposit", source: URL_ } };
  const t = P.storefrontText(p, { broker_name: "Sample Broker", prc_no: "S-1", dhsud_no: "D-2" });
  assert.match(t, /Cost to move in: 2 months deposit/);
  assert.match(t, /Floor area: 48 sqm/);
  assert.match(t, /Mapiles Realty Corporate H[\s\S]*Sample Broker[\s\S]*PRC license no\. S-1/);
  assert.match(t, /https:\/\/www\.flameph\.org\/real-estate-for-msmes\/properties\/RE-0007$/);
  assert.doesNotMatch(t, /mapiles\.ai/);
  assert.ok(t.length <= 5000);
});

test("only admins and accredited sellers copy, and only live properties leave flameph.org", async () => {
  const route = await read("src/app/api/ecosystem/property/route.ts");
  assert.match(route, /readSiteCall\(admin, req, "property-share"\)/);
  assert.match(route, /userForSub\(admin, call\.client, String\(call\.claims\.sub \?\? ""\)\)/);
  assert.match(route, /isAccreditedSeller\(admin, userId\)/);
  assert.match(route, /status !== "live"/);
  assert.doesNotMatch(route, /admin_note|confirmed_by|Access-Control-Allow-Origin|\.insert\(|\.update\(/);
  const act = await read("src/app/account/mapiles-properties/actions.ts");
  assert.ok(act.indexOf("isAccreditedSeller(") > 0 && act.indexOf("isAccreditedSeller(") < act.indexOf("addMapilesLinks("), "checked before anything is copied");
  const copy = await read("src/lib/mapiles-copy-server.ts");
  assert.ok(copy.indexOf("copyAllowed(") < copy.indexOf("fetchLimited("), "Mapiles' permission is checked before mapiles.ai is opened");
  assert.doesNotMatch(copy, /status: "live"/);
});

test("the MarketplacePH page for one property is one of the addresses members may be sent to", async () => {
  const E = await load("src/lib/ecosystem.ts");
  assert.equal(E.ecoTarget("marketplaceph", "/sell/property/RE-0001"), "https://www.marketplaceph.com/sell/property/RE-0001");
  assert.equal(E.ecoTarget("marketplaceph", "/sell/property/RE-0001/x"), null);
  assert.equal(E.ecoTarget("marketplaceph", "/sell/property/abc"), null);
});

test("member pages with a loading screen are never left blank after a save (Next.js 15.5)", async () => {
  for (const f of ["src/app/account/layout.tsx", "src/app/(member)/layout.tsx"]) assert.match(await read(f), /<NeverBlank>\{children\}<\/NeverBlank>/, f);
  assert.match(await read("src/components/loading/NeverBlank.tsx"), /childElementCount === 0\) router\.refresh\(\)/);
});

test("a save on a member page never stays on \"Saving…\": the screen looks again after a button or a form", async () => {
  const src = await read("src/components/loading/NeverBlank.tsx");
  for (const t of ['addEventListener("submit", pressed, true)', 'addEventListener("click", pressed, true)', "LOOK_AGAIN.map((ms) => setTimeout(() => lookAgain("]) assert.ok(src.includes(t), t);
  // Every page with a loading screen sits inside one of the two layouts that use it.
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(new URL("../src/app/", import.meta.url), { recursive: true })).filter((f) => f.endsWith("loading.tsx"));
  assert.ok(files.length > 5);
  for (const f of files) assert.match(f, /^(account|\(member\))\//, f);
});
