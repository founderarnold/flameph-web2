import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const js = ts.transpileModule(await read("src/lib/properties.ts"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const P = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
const [migration, server, actions, chat, inquire, page, partnerPage, submit] = await Promise.all([
  "supabase/migrations/0083_property_listings.sql", "src/lib/properties-server.ts", "src/app/admin/real-estate/listings/actions.ts", "src/app/account/message-actions.ts",
  "src/components/real-estate/InquireInChat.tsx", "src/app/real-estate-for-msmes/properties/[code]/page.tsx", "src/app/admin/real-estate/listings/partner/page.tsx", "src/app/api/submit/route.ts",
].map(read));

const TYPES = ["Office", "Commercial space"];
const good = { title: "Corner shop space", property_type: "Office", offer: "lease", price: "₱25,000", price_on: "2026-12-20", province: "Pampanga", city: "Angeles City", checked_on: "2026-12-27", fact_power: " Own  meter ", fact_made_up: "x" };
const TODAY = "2026-12-28";

test("the admin form is cleaned, and mistakes get a plain message", () => {
  const r = P.cleanProperty(good, TYPES, TODAY);
  assert.ok(r.ok);
  assert.equal(r.value.price, 25000);
  assert.deepEqual(r.value.facts, { power: "Own meter" });
  for (const [change, problem] of [[{ title: "Shop" }, "title"], [{ property_type: "Castle" }, "type"], [{ offer: "swap" }, "offer"], [{ city: "" }, "place"], [{ price: "-5" }, "number"], [{ price: "25k" }, "number"], [{ checked_on: "2027-01-05" }, "date_in_future"]]) {
    const x = P.cleanProperty({ ...good, ...change }, TYPES, TODAY);
    assert.equal(x.problem, problem);
    assert.ok(P.PROPERTY_PROBLEMS[problem]);
  }
  assert.equal(P.cleanProperty({ ...good, checked_on: "2026-02-31" }, TYPES, TODAY).value.checked_on, null);
});

test("every rule the database refuses with has a plain message", () => {
  for (const [, code] of migration.matchAll(/raise exception '([a-z_]+)'/g)) if (code !== "invalid") assert.equal(P.propertyProblem(`P0001: ${code}`), code);
  assert.equal(P.propertyProblem('relation "property_listings" does not exist'), "unavailable");
  assert.equal(P.propertyProblem("anything else"), "failed");
});

test("properties show only while the broker's details are confirmed and not expired", () => {
  const p = P.readPartner({ broker_name: "Sample", prc_no: "0", confirmed_by: "A", confirmed_on: "2026-12-01", valid_until: "2026-12-28" });
  assert.equal(P.partnerReady(p, TODAY), true);
  assert.equal(P.partnerReady(p, "2026-12-29"), false);
  assert.equal(P.partnerReady(P.readPartner(null), TODAY), false);
  assert.match(server, /const open = async \(\) => partnerReady\(await getPartner\(\), manilaToday\(\)\)/);
  assert.match(server, /\(await open\(\)\) \? publicRows\(\) : \[\]/);
  assert.match(server, /&& \(await open\(\)\) \? publicRow\(c\) : null/);
  // No license number is written into the code or the database update: only an admin types it.
  assert.doesNotMatch(partnerPage + actions + migration, /PRC[^\n]{0,20}\d{5,}/);
});

test("a check older than 30 days warns and turns Share off", () => {
  assert.equal(P.needsCheck("2026-11-28", TODAY), false);
  assert.equal(P.needsCheck("2026-11-27", TODAY), true);
  assert.equal(P.needsCheck(null, TODAY), true);
  assert.match(page, /const share = !gone && !old;/);
});

test("filters: a property without a price stays in the list", () => {
  const p = { property_type: "Office", offer: "lease", province: "Pampanga", price: 25000 };
  const f = (q) => P.readFilter(q);
  assert.equal(P.matches(p, f({})), true);
  assert.equal(P.matches(p, f({ max: "25,000", offer: "lease" })), true);
  assert.equal(P.matches(p, f({ max: "10000" })), false);
  assert.equal(P.matches({ ...p, price: null }, f({ max: "10000" })), true);
  assert.equal(P.matches(p, f({ type: "Warehouse" })), false);
  assert.deepEqual(f({ offer: "swap", max: "lots", type: ["a", "b"] }), { q: "", type: "", offer: "", province: "", max: null });
  const home = { ...p, code: "RE-0009", title: "Sample Townhouse", city: "Parañaque City", area: "Green Homes", facts: { kind: "Townhouse", developer: "Sample Land" }, property_type: "Residential property" };
  for (const q of ["paranaque", "green sample", "re-0009", "TOWNHOUSE pampanga"]) assert.equal(P.matches(home, f({ q })), true, q);
  assert.equal(P.matches(home, f({ q: "cebu" })), false);
  assert.ok(P.matches(home, f({ type: "Townhouse" })) && P.matches(home, f({ type: "Residential property" })), "old shared links still work");
});

test("a long list has pages, and the page links keep the answers", () => {
  const list = Array.from({ length: 50 }, (_, i) => i);
  assert.deepEqual([P.pageOf(list, "3").items, P.pageOf(list, "99").at, P.pageOf(list, "x").at, P.pageOf([], 1).pages], [[48, 49], 3, 1, 1]);
  assert.equal(P.listHref(P.readFilter({ q: "angeles", offer: "sale" }), 2), "/real-estate-for-msmes/properties?q=angeles&offer=sale&page=2");
  assert.equal(P.listHref(P.readFilter({})), "/real-estate-for-msmes/properties");
});

test("Inquire in chat names the property, keeps the person's words, and never sends by itself", () => {
  assert.equal(P.inquiryText(" Is it open? ", { code: "RE-0001", title: "Shop" }, "https://x"), "About RE-0001, Shop\n\nIs it open?\n\nhttps://x");
  assert.match(inquire, /onClick=\{\(\) => fill\(q\)\}/);
  assert.match(inquire, /Nothing is sent until you press Send/);
  assert.equal([...inquire.matchAll(/askAboutProperty\(/g)].length, 1);
  assert.match(chat, /start_business_chat", \{ p_business: to\.id \}/);
  assert.match(chat, /start_conversation", \{ p_other: to\.id \}/);
  assert.match(chat, /new_account_links/);
});

test("visitors can never read the office note or who confirmed the details; only admins write", () => {
  assert.doesNotMatch(P.PROPERTY_COLS, /admin_note|created_by|updated_by/);
  const grant = migration.match(/grant select \(([^)]*)\) on public\.property_listings/)[1];
  assert.deepEqual(P.PROPERTY_COLS.split(", ").filter((c) => !grant.includes(c)), []);
  assert.doesNotMatch(grant, /admin_note|created_by|updated_by/);
  assert.match(actions, /key: PARTNER_KEY, value: v, is_public: false/);
  assert.equal([...actions.matchAll(/export async function/g)].length, [...actions.matchAll(/= await adminContext\(\["super_admin", "admin"\]\)/g)].length);
});

test("the property form keeps the number of the property asked about, and nothing else a visitor adds", () => {
  assert.match(submit, /PROPERTY_CODE\.test\(/);
  assert.ok(P.PROPERTY_CODE.test("RE-0001"));
  assert.ok(!P.PROPERTY_CODE.test("RE-0001<b>"));
});
