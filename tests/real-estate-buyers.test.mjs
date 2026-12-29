import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const url = async (path, swap = (s) => s) => `data:text/javascript;base64,${Buffer.from(swap(ts.transpileModule(await read(path), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText)).toString("base64")}`;
const roles = await url("src/lib/real-estate-roles.ts");
const [F, S, C] = await Promise.all([url("src/lib/buyer-form.ts"), url("src/lib/buyer-screening.ts"), url("src/lib/form-clean.ts", (s) => s.replace("@/lib/real-estate-roles", roles))].map(async (u) => import(await u)));
const TODAY = "2026-12-29";
const buyer = (x = {}) => ({ payment: F.PAYMENTS.pagibig, name: "Sample Buyer", birth_date: "1990-01-05", province: "Pampanga", work: F.WORKS[0], income: "40000", loans: "0", pagibig: F.PAGIBIG[0], housing_loan: "No", has_co: "No", ...x });
const way = (a, key, price) => S.screen(a, TODAY, price).ways.find((w) => w.key === key);

test("age is counted to the day, and broken dates are not guessed", () => {
  assert.equal(S.ageOn("2008-12-29", TODAY), 18);
  assert.equal(S.ageOn("2008-12-30", TODAY), 17);
  for (const bad of [undefined, "", "29/12/2008", "2030-01-01"]) assert.equal(S.ageOn(bad, TODAY), null);
});

test("the monthly payment that fits is 35% of all income, less other loans", () => {
  assert.equal(S.screen(buyer({ other_income: "10000", loans: "2500" }), TODAY).room, 15000);
  assert.equal(S.screen(buyer({ has_co: "Yes", co_income: "20000" }), TODAY).room, 21000);
  assert.equal(S.screen(buyer({ has_co: "No", co_income: "20000" }), TODAY).room, 14000, "a co-borrower who was taken out does not count");
  assert.equal(S.screen(buyer({ loans: "90000" }), TODAY).room, 0);
  assert.ok(Math.abs(S.monthly(1_000_000, 30, 0.07) - 6653.02) < 0.1);
});

test("regular Pag-IBIG: savings, age, missed payments and price", () => {
  assert.equal(way(buyer(), "pagibig", 1_500_000).result, "ready");
  assert.equal(way(buyer(), "pagibig", 5_000_000).result, "fix");
  assert.equal(way(buyer(), "pagibig").result, "confirm", "no price yet");
  assert.equal(way(buyer({ pagibig: F.PAGIBIG[1] }), "pagibig", 1_500_000).result, "fix");
  assert.equal(way(buyer({ pagibig: F.PAGIBIG[3] }), "pagibig", 1_500_000).result, "confirm");
  assert.equal(way(buyer({ birth_date: "1960-01-05" }), "pagibig", 500_000).result, "fix");
  assert.equal(way(buyer({ housing_loan: F.HOUSING_LOAN[2] }), "bank", 1_500_000).result, "fix");
  assert.equal(way(buyer({ income: "900000" }), "pagibig", 15_000_000).result, "fix", "over the largest loan");
});

test("4PH: first home only, income limits by place, OFWs without one", () => {
  const no = (a, price) => way(a, "4ph", price).points.filter((p) => p.ok === false).length;
  assert.equal(no(buyer({ income: "30000" }), 900_000), 0);
  assert.equal(no(buyer({ income: "40000" })), 1, "over the limit outside Metro Manila");
  assert.equal(no(buyer({ income: "40000", province: "Metro Manila (NCR)" })), 0);
  assert.equal(no(buyer({ income: "120000", work: F.WORKS[1] })), 0);
  assert.equal(no(buyer({ income: "30000", housing_loan: F.HOUSING_LOAN[1] })), 1);
  assert.equal(no(buyer({ income: "30000" }), 3_000_000), 1);
});

test("cash compares the money ready with the price", () => {
  assert.equal(way(buyer({ cash_ready: "1000000" }), "cash", 900_000).points[0].ok, true);
  assert.equal(way(buyer({ cash_ready: "100000" }), "cash", 900_000).points[0].ok, false);
  assert.equal(way(buyer(), "cash", 900_000).points[0].ok, null);
});

test("the guide never says approved, and names what to prepare for each kind of work", () => {
  const all = JSON.stringify([S.RESULT, F.PAYMENTS, S.screen(buyer(), TODAY, 1e6).ways, Object.keys(F.PAYMENTS).map((k) => F.WORKS.map((w) => S.papers(k, w)))]);
  assert.doesNotMatch(all, /approved|qualified|guarantee/i);
  assert.ok(S.papers("pagibig", F.WORKS[1]).some((x) => /remittance/.test(x)));
  assert.ok(S.papers("bank", F.WORKS[2]).some((x) => /DTI/.test(x)) && !S.papers("bank", F.WORKS[2]).some((x) => /Pag-IBIG/.test(x)));
});

test("the form asks the co-borrower and the spouse only when there is one, and always asks permission", () => {
  const full = { filled_by: F.FILLED_BY[0], payment: F.PAYMENTS.bank, name: "A B", birth_date: "1990-01-05", marital_status: "Single", email: "a@b.test", mobile: "0917 123 4567", address: "1 St", province: "Pampanga", city: "Angeles City", work: F.WORKS[0], employer: "Shop", position: "Clerk", income: "25000", loans: "0", pagibig: F.PAGIBIG[0], housing_loan: "No", has_co: "No", share_ok: "yes", guide_ok: "yes" };
  const ok = C.cleanForm(F.BUYER_FIELDS, { ...full, spouse: "X", co_name: "Y" });
  assert.equal(ok.ok, true, ok.error);
  assert.equal(ok.clean.spouse ?? ok.clean.co_name, undefined, "answers to closed questions are dropped");
  for (const k of ["share_ok", "guide_ok", "income", "birth_date"]) assert.equal(C.cleanForm(F.BUYER_FIELDS, { ...full, [k]: "" }).ok, false, k);
  assert.equal(C.cleanForm(F.BUYER_FIELDS, { ...full, has_co: "Yes" }).ok, false, "a co-borrower needs a name, income and their own yes");
  assert.match(F.buyerForm("Ana R.").fields.find((f) => f.name === "share_ok").label, /Ana R, Mapiles Realty Corporate H and FLAME PH/);
  assert.doesNotMatch(JSON.stringify(F.BUYER_FIELDS), /"name":"(tin|religion|photo|id_)/);
});

test("private answers stay out of the general forms, emails, notices and the visitor's phone", async () => {
  const [forms, route, server, page, sql] = await Promise.all(["src/lib/forms.ts", "src/app/api/real-estate/buyer/route.ts", "src/lib/buyers-server.ts", "src/app/account/buyers/[id]/page.tsx", "supabase/migrations/0085_property_buyers.sql"].map(read));
  assert.doesNotMatch(forms, /real-estate-buyer/);
  assert.match(server, /^import "server-only";/);
  assert.match(server, /row\.partner_id !== userId \|\| !\(await isPropertyPartner\(db, userId\)\)/);
  assert.match(server, /action: "buyer_details_open"/);
  assert.doesNotMatch(route.slice(route.indexOf("alertApplicant(partner.id")), /a\.(income|birth_date|address|loans|employer|co_)/);
  assert.match(page, /openBuyer\(db, id, user\.id\)/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.property_buyers from anon, authenticated/);
  assert.doesNotMatch(sql, /create policy/i);
});
