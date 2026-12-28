import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
    const block = forms.slice(forms.indexOf(`"${type}":`));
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
  assert.match(submit, /select\("reference_number"\)\.eq\("submission_id", saved\.id\)/);
  assert.match(submit, /Reference number: \$\{reference\}/);
  assert.match(form, /Your reference number/);
});
