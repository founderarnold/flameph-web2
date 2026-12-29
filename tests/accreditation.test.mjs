// Accreditation (29 Dec 2026): who is waiting, who may use the storefront tool, and what a store says about them.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as L from "../src/lib/mapiles-link.ts";
import * as R from "../src/lib/real-estate-roles.ts";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const signed = { participation: R.SIGNED_ANSWER, partner_title: "Marketing Associate" };

test("each application is waiting, accredited, an affiliate marketer, or stopped", () => {
  for (const s of ["interested", "application_submitted", "for_orientation", "requirements_incomplete", "under_review"]) assert.equal(R.standingOf("referrals", s, signed), "waiting", s);
  for (const s of ["approved", "active"]) {
    assert.equal(R.standingOf("referrals", s, signed), "accredited", s);
    assert.equal(R.standingOf("referrals", s, {}), "affiliate", s);
    assert.equal(R.standingOf("referrals", s, { partner_kind: "accredited" }), "accredited", s);
  }
  for (const s of ["company_approved", "onboarded"]) assert.equal(R.standingOf("careers", s, {}), "accredited", s);
  for (const s of ["submitted", "interview", "training"]) assert.equal(R.standingOf("careers", s, {}), "waiting", s);
  for (const [x, s] of [["referrals", "suspended"], ["referrals", "inactive"], ["careers", "not_selected"], ["careers", "withdrawn"]]) assert.equal(R.standingOf(x, s, signed), "stopped", s);
});

test("the team saved for a career applicant counts, and Corporate H is always the first team", () => {
  const role = R.partnerRole([], [{ answers: { position_applied: "Sales Manager", partner_team: "Team North" }, at: "2026-12-29" }]);
  assert.deepEqual([role.title, role.team], ["Sales Manager", "Team North"]);
  assert.equal(R.partnerRole([], [{ answers: { position_applied: "Sales Associate" }, at: "" }]).title, null);
  assert.deepEqual(R.readTeams(["Team  North", "team north", "", 5, "Mapiles Realty Corporate H"]), ["Mapiles Realty Corporate H", "Team North"]);
  assert.deepEqual(R.readTeams(null), ["Mapiles Realty Corporate H"]);
});

test("a store calls someone a broker or salesperson only after an admin checked the license", () => {
  const role = (license, kind = "accredited") => ({ kind, title: null, team: null, code: null, license });
  const l = { kind: "broker", no: "0012345", until: "2999-01-01", checked: "2026-12-01" };
  assert.equal(R.sellerAs(role(l)).sellerType, "real_estate_broker");
  assert.equal(R.sellerAs(role({ ...l, kind: "salesperson" })).postedBy, "salesperson");
  for (const r of [null, role(undefined), role({ ...l, checked: null }), role({ ...l, until: "2020-01-01" }), role(l, "affiliate")]) assert.deepEqual(R.sellerAs(r), { postedBy: "referral", sellerType: "referral_partner" });
});

test("several pasted links are read once each, with their agent code, at most ten", () => {
  const u = (n) => `https://mapiles.ai/properties/home-${n}`;
  assert.deepEqual(L.linksIn(`${u(1)}?ref=12345678\n${u(2)}, ${u(1)}\nhttps://evil.com/properties/x`), [`${u(1)}?ref=12345678`, u(2)]);
  assert.equal(L.linksIn(Array.from({ length: 15 }, (_, i) => u(i)).join("\n")).length, 10);
  assert.deepEqual(L.linksIn("hello"), []);
  assert.deepEqual(L.linksIn(null), []);
});

test("only admins accredit, and only admins and accredited sellers bring properties to a storefront", async () => {
  const [act, roles, account, page] = await Promise.all(["src/app/admin/real-estate/accreditation/actions.ts", "src/lib/property-referral-server.ts", "src/app/account/mapiles-properties/actions.ts", "src/app/real-estate-for-msmes/properties/[code]/page.tsx"].map(read));
  assert.equal([...act.matchAll(/export async function/g)].length, [...act.matchAll(/await adminContext\(\["super_admin", "admin"\]\)/g)].length);
  assert.match(act, /agreement_ok"\) !== "on"/);
  assert.match(roles, /if \(!\(await isPropertyPartner\(db, userId\)\)\) return false;/);
  assert.equal([...account.matchAll(/isAccreditedSeller\(db, user\.id\)/g)].length, 2);
  assert.match(page, /canStore && <CopyToStorefront/);
});
