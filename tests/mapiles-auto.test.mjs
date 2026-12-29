// Automatic Mapiles properties: what is read from the site map, what happens to each property, and what is never touched.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as S from "../src/lib/mapiles-sync.ts";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const T = "2026-12-29";
const found = (o = {}) => ({ price: 5000000, hash: "new", status: "live", row: { title: "New words", price: 5000000, status: "live" }, ...o });
const known = (o = {}) => ({ id: "1", status: "live", price: 5000000, updated_by: null, ...o, facts: { source: "https://mapiles.ai/properties/a", source_hash: "old", source_price: "5000000", ...o.facts } });

test("reads only property addresses from the site map, once each", () => {
  const x = (u) => `<url><loc>${u}</loc></url>`;
  assert.deepEqual(S.siteMapLinks(["https://mapiles.ai/properties/A-Home", "https://mapiles.ai/properties/a-home/", "https://mapiles.ai/properties/", "https://mapiles.ai/properties/brokerage", "https://mapiles.ai/for-sale/lot/", "https://evil.com/properties/x", "https://www.mapiles.ai/properties/b2"].map(x).join("")),
    ["https://mapiles.ai/properties/a-home", "https://mapiles.ai/properties/b2"]);
});

test("pre-selling waits for a confirmed developer, and a page that contradicts itself waits for a person", () => {
  assert.equal(S.statusFor({ presell: false, check: false }, "", []), "live");
  assert.equal(S.statusFor({ presell: true, check: false }, "Sample Homes", []), "draft");
  assert.equal(S.statusFor({ presell: true, check: false }, "Sample Homes", ["Sample Homes"]), "live");
  assert.equal(S.statusFor({ presell: true, check: false }, "", ["Sample Homes"]), "draft");
  assert.equal(S.statusFor({ presell: true, check: false }, "", [S.NO_DEVELOPER]), "live");
  assert.equal(S.statusFor({ presell: true, check: true }, "Sample Homes", ["Sample Homes"]), "draft");
});

test("a new property is added, the same one is left alone, a changed one is updated", () => {
  assert.equal(S.planFor(null, found(), T).act, "add");
  assert.equal(S.planFor(null, "gone", T).act, "none");
  assert.equal(S.planFor(known(), found({ hash: "old" }), T).act, "same");
  assert.deepEqual(S.planFor(known(), found(), T), { act: "change", patch: found().row });
  assert.equal(S.planFor(known({ status: "draft" }), found({ hash: "old" }), T).act, "change", "its developer was confirmed");
});

test("a listing its own agent sent in keeps that agent's code when mapiles.ai changes", () => {
  const row = { title: "New words", facts: { source: "https://mapiles.ai/properties/a", source_ref: "10000395", source_hash: "new" } };
  assert.equal(S.planFor(known({ facts: { source_ref: "12345678", ref_by: "agent" } }), found({ row }), T).patch.facts.source_ref, "12345678");
  assert.equal(S.planFor(known({ facts: { source_ref: "12345678" } }), found({ row }), T).patch.facts.source_ref, "10000395");
});

test("sold or removed: taken off the website, and back when mapiles.ai has it again", () => {
  const gone = S.planFor(known(), "gone", T);
  assert.equal(gone.patch.status, "closed");
  assert.equal(S.planFor(known({ status: "draft" }), "gone", T).patch.status, "hidden");
  assert.equal(S.planFor({ ...known(), ...gone.patch }, found({ hash: "old" }), T).act, "change");
  assert.equal(S.planFor({ ...known(), ...gone.patch }, "gone", T).act, "none");
});

test("what a person on the team wrote or hid stays; a new price at Mapiles still follows", () => {
  const mine = (o) => known({ updated_by: "admin", ...o });
  assert.equal(S.planFor(mine(), found(), T).act, "same");
  assert.deepEqual(S.planFor(mine(), found({ price: 5500000 }), T).patch, { facts: { ...mine().facts, source_hash: "new", source_price: "5500000" }, price: 5500000, price_on: T, checked_on: T });
  for (const status of ["hidden", "closed", "draft"]) assert.equal(S.planFor(mine({ status }), found({ price: 1 }), T).act, "none", status);
  assert.equal(S.planFor(mine(), "gone", T).patch.status, "closed");
  assert.equal(S.planFor(mine({ price: 4000000 }), found(), T).act, "none", "a corrected price is not called the same");
});

test("a property pasted by hand before is followed from now on, without changing its words", () => {
  const old = { ...known({ updated_by: null }), facts: { source: "https://mapiles.ai/properties/a" } };
  const p = S.planFor(old, found(), T);
  assert.deepEqual(p.patch, { facts: { source: old.facts.source, source_hash: "new", source_price: "5000000" }, checked_on: T });
});

test("an outage at mapiles.ai takes nothing down, and only one update runs at a time", () => {
  assert.equal(S.looksDown(60, 0), false);
  assert.equal(S.looksDown(60, 18), false);
  assert.equal(S.looksDown(60, 19), true);
  const a = S.readAuto({ on: true, run: { id: "web-1", until: 1000 } });
  assert.ok(S.busy(a, "web-2", 500) && !S.busy(a, "web-1", 500) && !S.busy(a, "web-2", 2000));
});

test("the saved switch survives broken data", () => {
  for (const v of [null, undefined, "x", 5, { developers: "a", last: 3, run: {} }]) { const a = S.readAuto(v); assert.equal(a.on, false); assert.deepEqual(a.developers, []); assert.equal(a.run, null); }
  assert.equal(S.readAuto({ agent: "10000395" }).agent, "10000395");
  assert.equal(S.readAuto({ agent: "abc" }).agent, "");
  assert.deepEqual(["House and Lot", "Townhouse", "Condominium", "lot", "Rawland", "Commercial Property", "Boat"].map(S.mapilesKind), ["House and lot", "Townhouse", "Condominium", "Lot", "Raw land", "Commercial", null]);
});

test("only admins switch it, Mapiles must have allowed it, and the storefront list goes only to accredited sellers who did not take it off", async () => {
  const [actions, server, cron, feed, route, vercel, config] = await Promise.all(["src/app/admin/real-estate/listings/auto-actions.ts", "src/lib/mapiles-sync-server.ts", "src/app/api/cron/mapiles/route.ts", "src/lib/mapiles-storefront-server.ts", "src/app/api/ecosystem/property-feed/route.ts", "vercel.json", "next.config.ts"].map(read));
  assert.equal([...actions.matchAll(/export async function/g)].length, [...actions.matchAll(/await adminContext\(\["super_admin", "admin"\]\)/g)].length);
  assert.match(actions, /fd\.get\("allowed"\) !== "yes"/);
  assert.match(actions, /fd\.get\("license"\) !== "yes"/);
  assert.match(server, /!auto\.on \|\| !copyAllowed\(partner\)/);
  assert.match(cron, /Bearer \$\{secret\}/);
  assert.match(feed, /if \(!\(await isAccreditedSeller\(db, userId\)\)\) return \{ result: "off"[^}]+\};\n[^\n]+readStorefront[^\n]+\n  if \(!set\.on\) return \{ result: "off"/);
  assert.match(feed, /on: v\.on !== false/);
  assert.match(route, /readSiteCall\(admin, req, "property-feed"\)/);
  assert.ok(JSON.parse(vercel).crons.some((c) => c.path === "/api/cron/mapiles"));
  assert.match(config, /pathname: "\/uploads\/photos\/\*\*"/);
});

test("the short public list keeps bedrooms and bathrooms, and only plain numbers", async () => {
  const P = await import("../src/lib/properties.ts");
  assert.deepEqual(P.roomsIn("Nice home\n\nProject: A\nBedrooms: 3\nBathrooms: 2.5\nFinish: Bare"), { bedrooms: "3", bathrooms: "2.5" });
  assert.deepEqual(P.roomsIn("Bedrooms: 3 to 4\nHas Bathrooms: 2 maybe"), {});
});
