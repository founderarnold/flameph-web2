import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");

test("service share: signed server call, the member's own selected service offers, accredited providers only", async () => {
  const r = await read("src/app/api/ecosystem/my-service-offers/route.ts");
  assert.match(r, /readSiteCall\(admin, req, "service-share"\)/, "only a signed, single-use call with its own purpose");
  assert.match(r, /userForSub\(admin, call\.client, String\(call\.claims\.sub \?\? ""\)\)/, "member comes from the site's pairwise sub");
  assert.match(r, /\.from\("partner_profiles"\)\.select\("status, categories"\)\.eq\("user_id", userId\)/, "checks accreditation");
  assert.match(r, /partner\?\.status === "accredited" && Array\.isArray\(partner\.categories\) && partner\.categories\.includes\("service_provider"\)/);
  assert.match(r, /\.eq\("user_id", userId\)\.eq\("kind", "service"\)\.eq\("status", "selected"\)/, "only that member's own selected service offers");
  assert.match(r, /valid_until >= today/, "expired offers stay out");
  assert.doesNotMatch(r, /commission|license_no|license_body|service_offer_references|client_contact|vetting_documents|score/, "no commission, licence numbers, references, scores or files");
  assert.match(r, /await log\(admin, call\.client, userId, "business_share"/, "every answer is logged");
  assert.doesNotMatch(r, /\.update\(|\.insert\(|\.delete\(|\.upsert\(/, "read only");
  assert.doesNotMatch(r, /Access-Control-Allow-Origin/, "server-to-server only");
});

test("service share does not change any sign-in code", async () => {
  const sso = await read("src/lib/ecosystem-sso.ts");
  assert.doesNotMatch(sso, /service-share|service_offers/);
});
