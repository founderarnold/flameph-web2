import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const load = async (path) => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(await read(path), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64")}`);
const [R, ROLES, P] = await Promise.all(["src/lib/property-referral.ts", "src/lib/real-estate-roles.ts", "src/lib/properties.ts"].map(load));
const BROKER = { broker_name: "Sample Broker", prc_no: "0000000" };

test("a partner's code goes only on real estate links, before the #part", () => {
  assert.equal(R.withReferrer("/real-estate-for-msmes/properties/RE-0001", "fp-10023"), "/real-estate-for-msmes/properties/RE-0001?by=FP-10023");
  assert.equal(R.withReferrer("/real-estate-for-msmes/find-property?listing=RE-0001#property-form", "FP-1"), "/real-estate-for-msmes/find-property?listing=RE-0001&by=FP-1#property-form");
  assert.equal(R.withReferrer("/join", "FP-1"), "/join");
  assert.equal(R.withReferrer("/real-estate-for-msmesX", "FP-1"), "/real-estate-for-msmesX");
  for (const bad of [null, "", "FP-", "10023", "FP-1&x=1", "FP-12345678901"]) assert.equal(R.withReferrer("/real-estate-for-msmes", bad), "/real-estate-for-msmes");
});

test("the phone remembers a link for 30 days, and broken data is ignored", () => {
  const now = 1e12, v = { code: "FP-1", name: "Ana R.", title: "Referral manager", at: now - 29 * 864e5 };
  assert.equal(R.readSaved(JSON.stringify(v), now).name, "Ana R.");
  assert.equal(R.readSaved(JSON.stringify({ ...v, at: now - 31 * 864e5 }), now), null);
  for (const bad of [null, "x", "{}", JSON.stringify({ ...v, code: "<b>" })]) assert.equal(R.readSaved(bad, now), null);
});

test("names are short, and the progress words never hold details", () => {
  assert.equal(R.shortName("Ana Maria Reyes"), "Ana R.");
  assert.equal(R.shortName("  "), "A partner");
  assert.equal(R.firstName("Juan Dela Cruz"), "Juan");
  assert.equal(R.PROGRESS.site_visit, R.PROGRESS.matching, "a viewing is not told to the partner");
});

test("accredited or affiliate: an admin's choice, then the form, then the newest approved record", () => {
  const row = (answers, at = "2026-12-01") => ({ answers, at });
  assert.equal(ROLES.partnerRole([], []), null);
  assert.equal(ROLES.partnerRole([row({ participation: "Not sure yet" })], []).kind, "affiliate");
  assert.deepEqual(ROLES.partnerRole([row({ participation: ROLES.SIGNED_ANSWER, partner_title: "Referral manager", partner_team: "Team A" })], []), { kind: "accredited", title: "Referral manager", team: "Team A" });
  assert.deepEqual(ROLES.partnerRole([row({ participation: ROLES.SIGNED_ANSWER, partner_title: "Referral manager", partner_kind: "affiliate" })], []), { kind: "affiliate", title: null, team: null });
  assert.equal(ROLES.partnerRole([row({ participation: ROLES.SIGNED_ANSWER, partner_title: "Licensed broker" })], []).title, null, "only the three positions of the agreement");
  assert.equal(ROLES.partnerRole([row({}, "2026-11-01")], [row({}, "2026-12-01")]).kind, "accredited");
});

test("the notes say what the owner asked for", () => {
  const acc = JSON.stringify(ROLES.ROLE_NOTES.accredited), aff = JSON.stringify(ROLES.ROLE_NOTES.affiliate);
  for (const w of ["accreditation agreement you signed", "bootcamps", "(PKS)", "referral sales associate, referral manager or referral director only", "not a licensed real estate broker or a licensed real estate salesperson"]) assert.ok(acc.includes(w), w);
  for (const w of ["affiliate marketing agreement", "freelancer or part-timer", "not a licensed real estate broker"]) assert.ok(aff.includes(w), w);
  const post = ROLES.postNotes(BROKER).join(" ");
  for (const w of ["affiliate marketing of Mapiles Realty", "Sample Broker, PRC license no. 0000000", "not a licensed real estate broker"]) assert.ok(post.includes(w), w);
  assert.ok(ROLES.brokerText(null).startsWith("Dr. Joliber Mapiles") && !/\d/.test(ROLES.brokerText(null)), "a license number is never guessed");
});

test("the PRC license travels with every shared caption and storefront copy", () => {
  const p = { code: "RE-0001", title: "Shop", property_type: "Office", offer: "lease", price: 1000, price_on: "2026-12-01", province: "Pampanga", city: "Angeles City", area: null, floor_sqm: null, lot_sqm: null, description: "x", facts: {}, photos: [] };
  for (const c of P.propertyCaptions(p, (l) => ROLES.captionNote(BROKER, l))) assert.match(c.text, /affiliate marketing.*PRC license no\. 0000000/s);
  const copy = P.storefrontText(p, { ...BROKER, dhsud_no: "" });
  assert.match(copy, /PRC license no\. 0000000/);
  assert.match(copy, /affiliate marketing of Mapiles Realty.*not a licensed real estate broker/);
});

test("one option on the partner form opens the accreditation questions", async () => {
  const forms = await read("src/lib/forms.ts"), links = await read("src/lib/real-estate-links.ts");
  assert.equal(forms.match(/showIf: \{ field: "participation", equals: SIGNED_ANSWER \}/g).length, 2);
  assert.ok(links.includes(`accredited: { participation: "${ROLES.SIGNED_ANSWER}" }`));
});

test("only the server records and reads referrals, and a problem there never stops a request", async () => {
  const [sql, server, submit, page] = await Promise.all(["supabase/migrations/0084_property_referrals.sql", "src/lib/property-referral-server.ts", "src/app/api/submit/route.ts", "src/app/account/referrals/page.tsx"].map(read));
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.property_referrals from anon, authenticated/);
  assert.match(sql, /grant execute on function public\.property_referral_add\([^)]*\) to service_role/);
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /commission|amount|peso/i);
  assert.match(server, /if \(error\) \{ console\.error/);
  assert.ok(submit.indexOf('from("submissions").insert') < submit.indexOf("await recordReferral("), "the request is saved first");
  assert.doesNotMatch(page, /mobile|budget"|email/);
});
