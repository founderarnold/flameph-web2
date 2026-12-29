import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [landing, propertyPage, referralPage, careersPage, disclaimer, forms, nav, migration] = await Promise.all([
  read("src/app/real-estate-for-msmes/page.tsx"),
  read("src/app/real-estate-for-msmes/find-property/page.tsx"),
  read("src/app/real-estate-for-msmes/referral-partner/page.tsx"),
  read("src/app/real-estate-for-msmes/careers/page.tsx"),
  read("src/components/real-estate/RealEstateDisclaimer.tsx"),
  read("src/lib/forms.ts"),
  read("src/content/nav.json"),
  read("supabase/migrations/0013_real_estate_funnels.sql"),
]);

test("the permanent route and all three separate journeys exist", () => {
  assert.match(nav, /Real Estate for MSMEs/);
  assert.match(landing, /Find the Right/);
  assert.match(propertyPage, /real-estate-property/);
  assert.match(referralPage, /real-estate-referral-partner/);
  assert.match(careersPage, /real-estate-career/);
});
test("forms record explicit consent and route to the real-estate administrator", () => {
  for (const type of ["real-estate-property", "real-estate-referral-partner", "real-estate-career"]) {
    const start = forms.indexOf(`\"${type}\":`);
    assert.ok(start > 0, type);
    const block = forms.slice(start, start + 6000);
    assert.match(block, /notificationAudience: "real-estate"/);
    assert.match(block, /type: "checkbox", required: true/);
  }
  assert.match(forms, /forward this property inquiry/);
  assert.match(forms, /does not authorize me to perform regulated real-estate activities/);
});

test("database domains are separated and private by default", () => {
  for (const table of ["property_inquiries", "corporate_h_referral_partners", "corporate_h_applications"]) {
    assert.match(migration, new RegExp(`create table if not exists public\\.${table}`, "i"));
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
  }
  assert.match(migration, /user_id = auth\.uid\(\)/);
  assert.doesNotMatch(migration, /create policy[^;]+for insert to (?:anon|authenticated)/i);
});

test("regulated activity and outcome claims remain qualified", () => {
  assert.match(landing, /independent organizations/);
  assert.match(landing, /does not make anyone a licensed broker or accredited salesperson/);
  assert.match(disclaimer, /Nothing on this page guarantees/);
  assert.match(careersPage, /does not automatically complete accreditation, licensing/);
});

// Step 1 repairs (owner, 28 Dec 2026)
const load = async (path) => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(await read(path), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64")}`);

test("every property tile and career card fills in an option its form really has", async () => {
  const links = await load("src/lib/real-estate-links.ts");
  const { FORMS } = await load("src/lib/forms.ts").catch(() => ({}));
  const optionsOf = (type, field) => {
    if (FORMS) return FORMS[type].fields.find((f) => f.name === field)?.options ?? [];
    const block = forms.slice(forms.indexOf(`"${type}":`)).replaceAll("options: PROPERTY_TYPES", `options: ${forms.match(/const PROPERTY_TYPES = (\[[^\]]*\])/)[1]}`);
    return JSON.parse(block.match(new RegExp(`name: "${field}"[^\\n]*options: (\\[[^\\]]*\\])`))[1]);
  };
  const needs = landing.slice(landing.indexOf("const NEEDS"), landing.indexOf("export default"));
  const titles = [...needs.matchAll(/^ {2}\["[^"]+", "([^"]+)"/gm)].map((m) => m[1]);
  assert.equal(titles.length, 10);
  for (const title of titles) {
    const answers = links.propertyDefaults(title);
    assert.ok(answers, title);
    for (const [field, value] of Object.entries(answers)) assert.ok(optionsOf("real-estate-property", field).includes(value), `${title}: ${value}`);
  }
  for (const [, role] of landing.matchAll(/careerHref\("([^"]+)"\)/g)) {
    assert.ok(optionsOf("real-estate-career", "position_applied").includes(links.careerDefaults(role)?.position_applied), role);
  }
  for (const bad of [undefined, "", "nope", "constructor", ["Warehouses"]]) assert.equal(links.propertyDefaults(bad), undefined);
});

test("the short address on posters opens the real estate pages", async () => {
  const config = await read("next.config.ts");
  assert.match(config, /source: "\/realestateformsmes", destination: "\/real-estate-for-msmes", permanent: true/);
  assert.match(config, /source: "\/realestateformsmes\/:path\*", destination: "\/real-estate-for-msmes\/:path\*"/);
});

test("the sender gets the reference number the database made", async () => {
  const [submit, form] = await Promise.all([read("src/app/api/submit/route.ts"), read("src/components/SubmissionForm.tsx")]);
  assert.match(submit, /select\("id, reference_number"\).eq\("submission_id", saved\.id\)/);
  assert.match(submit, /Reference number: \$\{reference\}/);
  assert.match(form, /Your reference number/);
});

// Six journeys (owner, 28 Dec 2026)
test("each of the six journey cards has its picture and opens a page that exists", async () => {
  const block = landing.slice(landing.indexOf("const JOURNEYS"), landing.indexOf("export default"));
  const images = [...block.matchAll(/image: "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(images).size, 6);
  for (const image of images) await access(new URL(`../public/real-estate/${image}.webp`, import.meta.url));
  for (const [, href] of block.matchAll(/href: "([^"]+)"/g)) await access(new URL(`../src/app${href}/page.tsx`, import.meta.url));
  const links = await load("src/lib/real-estate-links.ts"), roles = await read("src/lib/real-estate-roles.ts");
  for (const [, as] of block.matchAll(/partnerHref\("([^"]+)"\)/g)) assert.ok(roles.includes(`"${links.partnerDefaults(as).participation}"`));
  assert.match(forms, /name: "participation"[^\n]*options: \[PART_TIME_ANSWER, SIGNED_ANSWER/);
});

test("owner and owner-referral forms join the property list, with permission required", async () => {
  for (const [type, kind, consent] of [["real-estate-seller", "sell", "owner_authority"], ["real-estate-seller-referral", "refer_seller", "owner_permission"]]) {
    const block = forms.slice(forms.indexOf(`"${type}": {`)).split("\n  },")[0];
    assert.match(block, new RegExp(`saveAs: "real-estate-property", kind: "${kind}"`));
    assert.match(block, new RegExp(`name: "${consent}"[^\\n]*type: "checkbox", required: true`));
    assert.match(block, /propertyForwarding/);
    assert.match(block, /notificationAudience: "real-estate"/);
  }
  const submit = await read("src/app/api/submit/route.ts");
  assert.match(submit, /const savedType = def\.saveAs \?\? def\.type/);
  assert.match(submit, /REAL_ESTATE_REFERENCE_TABLES\[savedType\]/);
  const admin = await load("src/lib/real-estate-admin.ts");
  assert.equal(admin.propertyRequestKind({ request_kind: "sell" }), "Selling or leasing out");
  assert.equal(admin.propertyRequestKind({}), "Needs a property");
  assert.equal(admin.propertyRequestKind(null), "Needs a property");
});

// Step 2 (owner, 28 Dec 2026)
test("the property form asks for little first, and nothing required is hidden in Add more details", () => {
  for (const type of ["real-estate-property", "real-estate-seller"]) {
    const block = forms.slice(forms.indexOf(`"${type}": {`)).split("\n    ],")[0];
    const more = block.split("\n").filter((l) => l.includes("more: true"));
    assert.ok(more.length >= 4, type);
    for (const line of more) assert.doesNotMatch(line, /required: true/);
  }
});

test("every status the team can set has plain words for the member", async () => {
  const { REAL_ESTATE_ADMIN_SECTIONS } = await load("src/lib/real-estate-admin.ts");
  const r = await load("src/lib/property-requests.ts");
  for (const [section, config] of Object.entries(REAL_ESTATE_ADMIN_SECTIONS)) for (const status of config.statuses) {
    const kinds = section === "properties" ? ["find", "sell", "refer_seller"] : [undefined];
    for (const request_kind of kinds) assert.notEqual(r.requestStatus(r.requestGroup(section, { request_kind }), status).text === "In progress", true, `${section} ${status}`);
  }
  const line = r.requestSummary("refer_seller", { owner_name: "Ana", owner_mobile: "0917", property_type: "Office", city: "Mabalacat" });
  assert.equal(line, "Ana · Office · Mabalacat");
});

test("My property requests reads with the member's own login, and a status change tells the member once", async () => {
  const [page, actions] = await Promise.all([read("src/app/account/property-requests/page.tsx"), read("src/app/admin/actions.ts")]);
  assert.match(page, /requireUser\("\/account\/property-requests"\)/);
  assert.match(page, /\.eq\("user_id", user\.id\)/);
  assert.doesNotMatch(page, /createAdminClient/);
  assert.match(actions, /row\.status !== status/);
  assert.match(actions, /url: "\/account\/property-requests"/);
});

test("Mapiles Realty Corporate H is named as the only real estate partner on every page, form and record (owner, 28 Dec 2026)", async () => {
  const P = await load("src/lib/real-estate-partner.ts");
  assert.equal(P.RE_PARTNER_LINE, "Mapiles Realty Corporate H is the only authorized partner of FLAME PH for real estate careers and transactions.");
  assert.match(landing, /RE_PARTNER_LINE/);
  for (const page of ["find-property", "sell-property", "refer-seller", "referral-partner", "careers"]) assert.match(await read(`src/app/real-estate-for-msmes/${page}/page.tsx`), /<RealEstatePartnerNote who="/, page);
  assert.doesNotMatch(forms, /designated real-estate/, "people agree to a named company, not an unnamed partner");
  assert.match(await read("src/app/api/submit/route.ts"), /notificationAudience === "real-estate" \? \{ handled_by: RE_PARTNER \}/);
});
