// Owner, 29 Dec 2026: tell every applicant where they are and what to do next, approve from the Form inbox, chat both
// ways, and choose a position under Join Mapiles.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const load = async (p) => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64")}`);
const [R, A, P, L] = await Promise.all(["property-requests", "real-estate-admin", "real-estate-positions", "real-estate-links"].map((f) => load(`src/lib/${f}.ts`)));

test("every status says what to expect and what to do, and applications never move backwards on the line", () => {
  for (const [section, c] of Object.entries(A.REAL_ESTATE_ADMIN_SECTIONS)) for (const status of c.statuses) for (const kind of section === "properties" ? ["find", "sell", "refer_seller"] : [""]) {
    const n = R.nextStep(R.requestGroup(section, { request_kind: kind }), status);
    assert.ok(n.expect && n.todo, `${section} ${status} ${kind}`);
  }
  const step = (s) => R.requestStatus("referrals", s).step;
  assert.deepEqual(["application_submitted", "under_review", "for_orientation", "approved"].map(step), [0, 1, 2, 3]);
  assert.equal(R.stepsOf("referrals")[3], "Approved");
  assert.equal(R.stepsOf("sell"), R.REQUEST_STEPS);
});

test("each quick button is a status the database allows, and only a referral 'no' needs the extra mark", () => {
  for (const [section, list] of Object.entries(A.QUICK_DECISIONS)) for (const d of list) assert.ok(A.REAL_ESTATE_ADMIN_SECTIONS[section].statuses.includes(d.status), `${section} ${d.value}`);
  assert.equal(R.requestStatus("referrals", "inactive", { [R.DECLINED_KEY]: "yes" }).text, "Not approved this time");
  assert.equal(R.requestStatus("referrals", "inactive", {}).text, "Inactive");
  assert.equal(R.requestStatus("referrals", "approved", { [R.DECLINED_KEY]: "yes" }).text, "Approved");
  assert.equal(A.sectionOfType("real-estate-referral-partner"), "referrals");
  assert.equal(A.sectionOfType("affiliate"), null);
  assert.equal(A.typeOfSection("careers"), "real-estate-career");
});

test("team messages are kept with the answers, newest first, and broken ones are left out", () => {
  let d = { city: "Angeles" };
  for (let i = 0; i < 25; i++) d = R.addUpdate(d, { at: `2026-12-29T00:00:${String(i).padStart(2, "0")}Z`, status: "approved", text: `m${i}` });
  assert.equal(d.city, "Angeles");
  const list = R.teamUpdates(d);
  assert.equal(list.length, 20); assert.equal(list[0].text, "m24"); assert.equal(list[19].text, "m5");
  assert.deepEqual(R.teamUpdates({ team_updates: [null, "x", { at: 1 }] }), []);
  assert.deepEqual(R.teamUpdates(null), []);
});

test("the applicant's chat reads the row with their own login, and the admin box never hides which button was pressed", async () => {
  const chat = (await read("src/app/account/message-actions.ts")).split("export async function askAboutRequest")[1];
  assert.match(chat, /supabase\.from\(config\.table\)[^\n]*\.eq\("user_id", user\.id\)/);
  const box = await read("src/components/real-estate/ApplicantUpdate.tsx");
  assert.match(box, /name="record_id"/); assert.doesNotMatch(box, /name="id"/);
  assert.match(await read("src/app/admin/submissions/page.tsx"), /<ApplicantUpdate /);
  const act = (await read("src/app/admin/actions.ts")).split("export async function setRealEstateStatus")[1];
  assert.match(act.slice(0, 200), /adminContext\(\["super_admin", "admin"\]\)/);
});

test("Join Mapiles: two positions, the matching choice on their form, no director, and no pay figure", async () => {
  assert.deepEqual(P.POSITIONS.map((p) => [p.title, p.mapiles]), [["Marketing Associate", "Agent / Broker"], ["Sales Manager", "Manager"]]);
  for (const p of P.POSITIONS) assert.ok(L.careerDefaults(p.key), "the same names as the career links");
  const all = JSON.stringify([P.POSITIONS, P.JOIN_REASONS, P.EARNING_NOTES, P.JOIN_TIPS]);
  assert.doesNotMatch(all, /director|₱|\d+ ?%|guaranteed|passive income|downline/i);
  assert.match(all, /no fixed salary/);
  assert.equal(P.ownEstimate("2,000,000", "3", "2"), 120000);
  for (const bad of [["", "3", "1"], ["1000000", "0", "1"], ["1000000", "101", "1"], ["1000000", "3", "1.5"], ["abc", "3", "1"]]) assert.equal(P.ownEstimate(...bad), null);
});

test("the bootcamp link stays hidden until that page is on the website", async () => {
  const page = await read("src/app/account/property-requests/page.tsx");
  assert.match(page, /BOOTCAMP\.open && <Link href=\{BOOTCAMP\.path\}/);
  if (L.BOOTCAMP.open) await read(`src/app${L.BOOTCAMP.path}/page.tsx`);
});
