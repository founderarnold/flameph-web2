// 0065: richer member profiles and the premium FLAME PH digital ID (owner ask, 22 Dec 2026). The database rules are
// tested on a local copy with supabase/tests/0065-database-tests.sql; this file checks the form rules, the ID drawing,
// the downloads and that contact details stay hidden unless the member switches them on.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = async (p) => toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const M = await import(await js("src/lib/member-profile.ts"));
const sql = await read("supabase/migrations/0065_member_profiles_digital_id.sql");
const undo = await read("supabase/rollback/0065_member_profiles_digital_id_undo.sql");
const strip = (s) => s.replace(/--.*$/gm, "");

const form = (o) => {
  const one = (k) => (Array.isArray(o[k]) ? o[k][0] : o[k]) ?? null;
  const all = (k) => (Array.isArray(o[k]) ? o[k] : o[k] === undefined ? [] : [o[k]]);
  return M.readProfileForm(one, all);
};

test("links: https added, only web links, Facebook only for Facebook", () => {
  assert.equal(M.cleanLink("www.aling-maria.ph"), "https://www.aling-maria.ph");
  assert.equal(M.cleanLink("javascript:alert(1)"), null);
  assert.equal(M.cleanLink("data:text/html,x"), null);
  assert.equal(M.cleanLink("not a link"), null);
  assert.equal(M.cleanFacebook("facebook.com/alingmaria"), "https://facebook.com/alingmaria");
  assert.equal(M.cleanFacebook("http://www.facebook.com/x"), "https://www.facebook.com/x");
  assert.equal(M.cleanFacebook("https://evil.example/facebook.com"), null);
});

test("the form: 3 tags at most, affiliations need an organisation, switches off unless ticked", () => {
  const { row, bad } = form({ headline: "  Founder   &  CEO ", id_tag: ["Baker", "", "Baker", "Caterer", "Mentor"], website_url: "aling.ph",
    aff_org: ["Rotary Club", "", "Knights of Columbus"], aff_position: ["Member", "x", "Grand Knight"], aff_chapter: ["Naga", "", ""], show_affiliations: "on", id_show_website: "on" });
  assert.deepEqual(bad, []);
  assert.equal(row.headline, "Founder & CEO");
  assert.deepEqual(row.id_tags, ["Baker", "Caterer", "Mentor"]);
  assert.deepEqual(row.affiliations, [{ org: "Rotary Club", position: "Member", chapter: "Naga" }, { org: "Knights of Columbus", position: "Grand Knight", chapter: "" }]);
  assert.equal(row.show_affiliations, true);
  assert.equal(row.id_show_mobile, false);
  assert.equal(row.id_show_website, true);
  assert.equal(row.id_show_facebook, false);
  assert.deepEqual(form({ website_url: "javascript:x" }).bad, ["website"]);
  assert.deepEqual(form({ facebook_url: "instagram.com/x" }).bad, ["facebook"]);
  assert.equal(form({ show_affiliations: "on" }).row.show_affiliations, false, "nothing to show");
  assert.equal(M.cleanAffiliations([{ org: "A" }, { org: "" }, "x", null]).length, 1);
  assert.equal(M.cleanAffiliations(Array.from({ length: 9 }, () => ({ org: "A" }))).length, 6);
});

test("0065 is additive; contact details leave the database only when switched on", () => {
  const body = strip(sql);
  assert.doesNotMatch(body, /\b(drop table|drop column|delete from|truncate)\b/i);
  for (const c of ["cover_path", "headline", "id_tags", "about_business", "offerings", "looking_for", "website_url", "facebook_url", "affiliations",
    "show_affiliations", "id_show_mobile", "id_show_website", "id_show_facebook"]) assert.match(body, new RegExp(`add column if not exists ${c} `));
  assert.match(body, /id_show_mobile boolean not null default false/);
  assert.match(body, /'id_mobile', case when p\.id_show_mobile then/);
  assert.match(body, /'id_website', case when p\.id_show_website then/);
  assert.match(body, /'id_facebook', case when p\.id_show_facebook then/);
  assert.match(body, /'affiliations', case when p\.show_affiliations then/);
  assert.doesNotMatch(body, /'mobile', p\.mobile|'email'|'balance'|'spent'/);
  assert.match(body, /is_blocked_between\(who, me\)/);
  assert.match(body, /revoke all on function public\.member_business_card\(text\) from public, anon;/);
  assert.match(body, /grant execute on function public\.member_business_card\(text\) to authenticated;/);
  assert.match(body, /facebook\\\.com\|fb\\\.com\|fb\\\.me/);
  assert.match(undo, /drop column if exists id_show_mobile/);
  assert.match(undo, /create or replace function public\.member_business_card/);
  assert.doesNotMatch(undo, /id_show_mobile then/, "undo puts back the 0064 card");
});

test("the digital ID: credit-card size, every field from the member, QR to mini website or listing", async () => {
  const card = await read("src/components/id/DigitalIdCard.tsx");
  assert.match(card, /export const ID_W = 1012;/);
  assert.match(card, /export const ID_H = 638;/);
  for (const t of ["USER LEVEL", "NAME", "MEMBER ID", "SINCE", "STATUS", "BUSINESS", "BUSINESS PROFILE", "Build.", "Fuel.", "Empower.", "FLAMEPH.ORG"]) assert.ok(card.includes(t), t);
  assert.doesNotMatch(card, />Member ID</, "the level replaces the old Member ID words at the top right");
  const lib = await read("src/lib/digital-id.ts");
  assert.match(lib, /if \(card\.minisites\[0\]\) return \{ url: minisiteUrl/);
  assert.match(lib, /if \(card\.business\?\.slug\) return \{ url: `\$\{ORG\.url\}\/members\//);
  assert.match(lib, /website: card\.id_website, facebook: card\.id_facebook, mobile: card\.id_mobile/);
  const route = await read("src/app/api/digital-id/route.tsx");
  assert.match(route, /businessCard\(supabase, user\.id\)/, "only the member's own ID");
  assert.match(route, /status: 401/);
  assert.match(route, /private, no-store/);
  const img = await read("src/lib/digital-id-image.tsx");
  assert.match(img, /ID_DPI = 600/);
  assert.match(img, /withMetadata\(\{ density: ID_DPI \}\)/);
  const panel = await read("src/components/id/DigitalIdPanel.tsx");
  assert.match(panel, /\/api\/digital-id\?format=png/);
  assert.match(panel, /\/api\/digital-id\?format=jpg/);
  assert.match(panel, /85\.6 × 54 mm/);
});

test("business card: cover and photo buttons, profile sections, affiliations, mini website preview", async () => {
  const v = await read("src/components/people/BusinessCardView.tsx");
  assert.match(v, /<PhotoChanger kind="cover"/);
  assert.match(v, /<PhotoChanger kind="avatar"/);
  assert.match(v, /\{mine && .*<PhotoChanger kind="avatar"/s);
  for (const t of ["Business background", "Products and services", "Looking for from FLAME PH members", "Affiliations", "<DigitalIdPanel"]) assert.ok(v.includes(t), t);
  assert.ok(v.indexOf("<MinisiteThumb") < v.indexOf("Visit mini-website"), "preview before the Visit button");
  assert.match(await read("src/components/people/MinisiteThumb.tsx"), /loading="lazy"/);
  const prof = await read("src/app/account/profile/page.tsx");
  assert.match(prof, /<ProfileShowcaseTips \/>/);
  assert.match(prof, /<BusinessProfileForm /);
  assert.match(prof, /<PhotoChanger kind="cover"/);
  const tips = await read("src/components/profile/BusinessProfileForm.tsx");
  for (const t of ["clear photo of your face", "digital ID", "Show my affiliations to other members", "My mobile number", "Rotary", "Knights of Columbus"]) assert.ok(tips.includes(t), t);
});
