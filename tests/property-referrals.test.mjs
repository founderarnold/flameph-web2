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
  for (const bad of [null, "", "FP-", "10023", "FP-1-039", "FP-12345678901", "<b>"]) assert.equal(R.withReferrer("/real-estate-for-msmes", bad), "/real-estate-for-msmes");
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
  assert.deepEqual(ROLES.partnerRole([row({ participation: ROLES.SIGNED_ANSWER, partner_title: "Referral manager", partner_team: "Team A", mapiles_code: "12345678" })], []), { kind: "accredited", title: "Sales Manager", team: "Team A", code: "12345678" });
  assert.deepEqual(ROLES.partnerRole([row({ participation: ROLES.SIGNED_ANSWER, partner_title: "Referral manager", partner_kind: "affiliate", mapiles_code: "12345678" })], []), { kind: "affiliate", title: null, team: null, code: null });
  assert.equal(ROLES.partnerRole([row({ participation: ROLES.SIGNED_ANSWER, partner_title: "Licensed broker" })], []).title, null, "only the two positions");
  for (const [old, now] of [["Referral sales associate", "Marketing Associate"], ["Referral director", "Sales Manager"], ["Marketing Associate", "Marketing Associate"]]) assert.equal(ROLES.partnerRole([row({ participation: ROLES.SIGNED_ANSWER, partner_title: old })], []).title, now);
  assert.deepEqual(ROLES.PARTNER_TITLES, ["Marketing Associate", "Sales Manager"], "owner, 29 Dec 2026: no director");
  assert.equal(ROLES.partnerRole([row({}, "2026-11-01")], [row({}, "2026-12-01")]).kind, "accredited");
});

test("the notes say what the owner asked for", () => {
  const acc = JSON.stringify(ROLES.ROLE_NOTES.accredited), aff = JSON.stringify(ROLES.ROLE_NOTES.affiliate);
  for (const w of ["accreditation agreement you signed", "bootcamps", "(PKS)", "a Marketing Associate or a Sales Manager", "Some accredited partners are also licensed real estate brokers or licensed real estate salespersons"]) assert.ok(acc.includes(w), w);
  for (const w of ["affiliate marketing agreement", "freelancer or part-timer", "invited by a Mapiles Realty agent"]) assert.ok(aff.includes(w), w);
  const post = ROLES.postNotes(BROKER).join(" ");
  for (const w of ["affiliate marketing of Mapiles Realty", "Sample Broker, PRC license no. 0000000", "Some are accredited licensed brokers or licensed salespersons. Others are referral partners or affiliate marketers."]) assert.ok(post.includes(w), w);
  assert.doesNotMatch(acc + aff + post, /not all|you are not a licensed/i, "owner, 29 Dec 2026");
  assert.ok(ROLES.brokerText(null).startsWith("Dr. Joliber Mapiles") && !/\d/.test(ROLES.brokerText(null)), "a license number is never guessed");
});

test("the PRC license travels with every shared caption and storefront copy", () => {
  const p = { code: "RE-0001", title: "Shop", property_type: "Office", offer: "lease", price: 1000, price_on: "2026-12-01", province: "Pampanga", city: "Angeles City", area: null, floor_sqm: null, lot_sqm: null, description: "x", facts: {}, photos: [] };
  for (const c of P.propertyCaptions(p, (l) => ROLES.captionNote(BROKER, l))) assert.match(c.text, /affiliate marketing.*PRC license no\. 0000000/s);
  for (const c of P.propertyCaptions(p, (l) => ROLES.captionNote(BROKER, l))) assert.doesNotMatch(c.text, /not all|hindi lahat/i, "the broker's license is enough in a caption");
  const copy = P.storefrontText(p, { ...BROKER, dhsud_no: "" });
  assert.match(copy, /PRC license no\. 0000000/);
  assert.match(copy, /affiliate marketing of Mapiles Realty/);
  const by = { text: ROLES.sharerText({ kind: "affiliate", agent: "12345678" }), agent: "12345678", path: "/real-estate-for-msmes/properties/RE-0001?by=FP-7-5678" };
  assert.match(P.storefrontText(p, { ...BROKER, dhsud_no: "" }, by), /Posted by: FLAME PH affiliate marketer \(from Mapiles agent code ending 5678\)\. Property from Mapiles agent code 12345678\..*https:\/\/www\.flameph\.org\/real-estate-for-msmes\/properties\/RE-0001\?by=FP-7-5678/s);
});

test("one option on the partner form opens the accreditation questions", async () => {
  const forms = await read("src/lib/forms.ts"), links = await read("src/lib/real-estate-links.ts");
  assert.match(forms, /const signed = \{ field: "participation", equals: SIGNED_ANSWER \};/);
  for (const n of ["partner_title", "partner_team", "mapiles_code", "own_license"]) assert.match(forms, new RegExp(`name: "${n}"[^\\n]*showIf: signed`), n);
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

test("two kinds of links: the Mapiles code for accredited partners, code plus last 4 digits for freelancers", () => {
  const acc = { kind: "accredited", code: "12345678" }, aff = { kind: "affiliate", code: "12345678" }, page = "/real-estate-for-msmes/properties/RE-0001";
  assert.equal(R.withReferrer(page, R.partnerTag(acc, "FP-7", "87654321")), `${page}?ref=12345678`, "an accredited partner always uses their own code");
  assert.equal(R.withReferrer(page, R.partnerTag(aff, "FP-7", "87654321")), `${page}?by=FP-7-4321`, "the property's agent when it is known");
  assert.equal(R.withReferrer(page, R.partnerTag(aff, "FP-7")), `${page}?by=FP-7-5678`, "else the agent who invited them");
  assert.equal(R.partnerTag({ kind: "affiliate", code: null }, "FP-7"), null, "no link without an origin");
  assert.equal(R.partnerTag({ kind: "accredited", code: null }, "FP-7"), "FP-7");
  assert.equal(R.partnerTag(null, "FP-7"), "FP-7");
});

test("links survive what social media apps do to them", () => {
  const read = (q) => { const u = new URLSearchParams(q); return R.referrerIn({ ref: u.get("ref"), by: u.get("by") }); };
  assert.equal(read("?ref=12345678&fbclid=IwAR0abc_x-9"), "12345678");
  assert.equal(read("?by=fp-7-5678&utm_source=ig&igsh=abc"), "FP-7-5678");
  for (const end of [".", ",", ")", "!", "%20", "%0A", "'", "/"]) { assert.equal(read(`?ref=12345678${end}`), "12345678", end); assert.equal(read(`?by=FP-7-5678${end}`), "FP-7-5678", end); }
  assert.equal(read("?by=FP-7"), "FP-7", "links shared before 29 Dec 2026 still work");
  for (const bad of ["?ref=123", "?ref=1234567890123", "?ref=12345678abc", "?by=FP-7-56789", "?ref[]=1", ""]) assert.equal(read(bad), null, bad);
});

test("an agent code is read from a pasted Mapiles link or a plain number", () => {
  for (const v of ["https://mapiles.ai/?ref=12345678", "https://mapiles.ai/properties/a-b?x=1&ref=12345678#top", "Look: https://mapiles.ai/?ref=12345678 thanks", " 12345678 "]) assert.equal(ROLES.agentCode(v), "12345678", v);
  for (const v of ["", null, "https://mapiles.ai/", "0917 123 4567", "FP-10023", "ref=abc", "12345"]) assert.equal(ROLES.agentCode(v), null, String(v));
});

test("the preview keeps the partner's code, search engines get the plain address, and the picture is small", async () => {
  const [m, page, og] = await Promise.all(["src/lib/real-estate-share-meta.ts", "src/app/real-estate-for-msmes/properties/[code]/page.tsx", "src/app/real-estate-for-msmes/properties/[code]/opengraph-image.tsx"].map(read));
  assert.match(m, /withReferrer\(path, by\?\.code\)/);
  assert.match(page, /canonical: propertyPath\(p\.code\)/);
  assert.match(og, /image\/jpeg/);
  assert.match(og, /flameph-logo\.png/);
});

test("a partner's own license shows only after an admin checked it, and only while it is valid", () => {
  const a = { own_license: ROLES.LICENSE_ANSWERS.broker, own_prc_no: "0001234", own_prc_until: "2027-06-30" };
  const l = ROLES.ownLicense(a);
  assert.deepEqual(l, { kind: "broker", no: "0001234", until: "2027-06-30", checked: null });
  assert.equal(ROLES.licenseShows(l, "2026-12-29"), false, "typed, not checked");
  assert.equal(ROLES.licenseShows({ ...l, checked: "2026-12-29" }, "2026-12-29"), true);
  assert.equal(ROLES.licenseShows({ ...l, checked: "2026-12-29" }, "2027-07-01"), false, "expired");
  assert.equal(ROLES.ownLicense({ ...a, own_license: ROLES.LICENSE_ANSWERS.none }), null);
  assert.equal(ROLES.ownLicense({ ...a, own_prc_no: "abc" }), null);
  const until = "2999-01-01", s = { kind: "accredited", title: "Referral manager", agent: "12345678" };
  assert.match(ROLES.sharerText({ ...s, license: { ...l, until, checked: "2026-12-29" } }), /accredited with Mapiles Realty, licensed real estate broker, PRC license no\. 0001234 \(agent code 12345678\)/);
  assert.doesNotMatch(ROLES.sharerText({ ...s, license: { ...l, until } }), /0001234/);
  assert.match(ROLES.captionNote(BROKER, "en", { ...s, license: { ...l, until, checked: "2026-12-29" } }), /0001234.*Sample Broker, PRC license no\. 0000000/, "always beside the broker's own license");
});

test("a visitor's question has its own box, reaches the poster, and codes are saved at sign-up", async () => {
  const [forms, submit, who, ui] = await Promise.all(["src/lib/forms.ts", "src/app/api/submit/route.ts", "src/lib/property-chat-server.ts", "src/components/real-estate/InquireInChat.tsx"].map(read));
  const q = forms.slice(forms.indexOf('"real-estate-question"'));
  assert.match(q.slice(0, 1500), /name: "question"[^\n]*type: "textarea"[^\n]*required: true/);
  assert.match(submit, /tellPoster\(/);
  const note = await read("src/components/real-estate/ReferredBy.tsx");
  assert.match(note, /They will see your name, contact details and question/, "the form never says the partner sees less than they do");
  assert.match(submit, /inviterCode\(/);
  assert.match(who, /isPropertyPartner|approved/);
  assert.match(ui, /Send it without an account/);
});
