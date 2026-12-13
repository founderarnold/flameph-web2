// Role dashboards for fulfillment hub operators, volunteer professionals, resource speakers and affiliates (1 Dec 2026),
// and no repeated My Business Pages for business owners. No role exists for these four groups and none is created:
// a member's OWN sign-up (existing Get Involved forms, stored in submissions) opens the dashboard in My Workspaces.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const cache = new Map();
async function load(p) {
  if (cache.has(p)) return cache.get(p);
  let file = p, src;
  for (const ext of ["", ".ts", ".json"]) { try { src = await read(p + ext); file = p + ext; break; } catch {} }
  let js;
  if (file.endsWith(".json")) js = `export default ${src};`;
  else {
    js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
    for (const m of [...js.matchAll(/from "(@\/[^"]+)"/g)]) js = js.replace(`"${m[1]}"`, `"${await load(m[1].replace("@/", "src/"))}"`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
  cache.set(p, url);
  return url;
}
const M = await import(await load("src/lib/mobile-menu.ts"));
const S = await import(await load("src/lib/role-signups.ts"));
const F = await import(await load("src/lib/forms.ts"));
const NONE = { roles: [], accredited: false, categories: [], ownsBusiness: false, signups: [] };
const hrefs = (info) => M.roleLinks({ ...NONE, ...info }).map((l) => l.href);
const DASH = ["/workspace/fulfillment-hub", "/workspace/volunteer", "/workspace/speaker", "/workspace/affiliate"];

test("each sign-up opens its own dashboard and nothing else", () => {
  assert.deepEqual(hrefs({ signups: ["fulfillment_hub"] }), ["/workspace/fulfillment-hub"]);
  assert.deepEqual(hrefs({ signups: ["volunteer_pro"] }), ["/workspace/volunteer"]);
  assert.deepEqual(hrefs({ signups: ["resource_speaker"] }), ["/workspace/speaker"]);
  assert.deepEqual(hrefs({ signups: ["affiliate"] }), ["/workspace/affiliate"]);
  assert.deepEqual(hrefs({ signups: ["fulfillment_hub", "volunteer_pro", "resource_speaker", "affiliate"] }), DASH);
  assert.deepEqual(hrefs({}), [], "no sign-up, no role: no workspace");
  const row = M.roleLinks({ ...NONE, signups: ["resource_speaker"] })[0];
  assert.equal(row.forWho, "Resource Speaker sign-up");
});

test("roles and partner accreditation never open these dashboards (only a sign-up does)", () => {
  const big = { roles: ["super_admin", "admin", "finance"], accredited: true, categories: ["supplier", "toll_manufacturer"], ownsBusiness: true };
  for (const h of DASH) assert.ok(!hrefs(big).includes(h), h);
});

test("the addresses in the menu match the dashboards' own list, and each page exists and checks sign-in", async () => {
  for (const [k, href] of Object.entries(S.SIGNUP_DASHBOARDS)) {
    const l = M.ROLE_LINKS.find((x) => x.signup === k);
    assert.equal(l?.href, href, k);
    assert.equal(l.access, "member");
    assert.ok(M.SIGNUP_NAMES[k], k);
    const src = await read(`src/app/(member)${href}/page.tsx`);
    assert.match(src, new RegExp(`requireUser\\("${href.replace(/\//g, "\\/")}"\\)`), href);
    assert.match(src, /robots: \{ index: false \}/, `${href} not indexed`);
  }
});

test("which sign-ups count: form type, and the 'joining as' answer where the form asks", () => {
  const k = S.signupKeysOf;
  assert.deepEqual(k("fulfillment", {}), ["fulfillment_hub"]);
  assert.deepEqual(k("fulfillment-waitlist", { role: "Fulfillment hub operator (I have space, staff or riders)" }), ["fulfillment_hub"]);
  assert.deepEqual(k("fulfillment-waitlist", { role: "Both" }), ["fulfillment_hub"]);
  assert.deepEqual(k("fulfillment-waitlist", { role: "MSME brand owner (I want my products distributed)" }), [], "brand owners are not hub operators");
  assert.deepEqual(k("professional-services", {}), ["volunteer_pro"]);
  assert.deepEqual(k("mentor", {}), ["volunteer_pro"]);
  assert.deepEqual(k("volunteer", {}), ["volunteer_pro"]);
  assert.deepEqual(k("speaker-mentor-waitlist", { role: "Mentor" }), ["volunteer_pro"]);
  assert.deepEqual(k("speaker-mentor-waitlist", { role: "Resource speaker" }), ["resource_speaker"]);
  assert.deepEqual(k("speaker-mentor-waitlist", { role: "Both" }), ["volunteer_pro", "resource_speaker"]);
  assert.deepEqual(k("resource-speaker", {}), ["resource_speaker"]);
  assert.deepEqual(k("workshop-join", { role: "Speaker or workshop facilitator" }), ["resource_speaker"]);
  assert.deepEqual(k("workshop-join", { role: "Mentor" }), ["volunteer_pro"]);
  assert.deepEqual(k("workshop-join", { role: "Participant (I want to learn)" }), []);
  assert.deepEqual(k("affiliate", {}), ["affiliate"]);
  assert.deepEqual(k("contact", {}), []);
  assert.deepEqual(k("chapter-builder", {}), []);
});

test("every form and 'joining as' answer used exists in the real forms", () => {
  for (const [key, rules] of Object.entries(S.SIGNUP_RULES)) {
    for (const r of rules) {
      const def = F.FORMS[r.type];
      assert.ok(def, `${key}: form ${r.type} exists`);
      if (r.role) {
        const opts = def.fields.find((f) => f.name === "role")?.options ?? [];
        assert.ok(opts.some((o) => r.role.test(o)), `${key}: ${r.type} has a matching role option`);
      }
    }
  }
});

test("the server reads only the member's own sign-ups, never internal notes or the IP fingerprint", async () => {
  const src = await read("src/lib/role-signups-server.ts");
  assert.match(src, /^import "server-only";/);
  assert.match(src, /const cols = "id, type, status, approval, created_at, data";/);
  assert.match(src, /e\?\.code === "42703"\)\) \[own, byEmail\] = await read\("id, type, status, created_at, data"\)/, "works before 0044 is applied");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /notes|ip_hash|select\("\*"\)/);
  assert.match(src, /\.eq\("user_id", userId\)/);
  // Forms sent before signing in: only rows with no account, matched to this account's CONFIRMED email, exactly.
  assert.match(src, /email && emailConfirmed\s*\?\s*admin\.from\("submissions"\)\.select\(cols\)\.is\("user_id", null\)\.ilike\("email", exactLike\(email\)\)/);
  assert.doesNotMatch(src, /\.(insert|update|upsert|delete)\(/, "reads only");
  assert.equal(S.exactLike("a_b%c@x.test"), "a\\_b\\%c@x.test");
});

test("Approved / Not approved: 0044 only adds three columns to the form inbox, keeps admin-only RLS, makes no role", async () => {
  const sql = await read("supabase/migrations/0044_signup_approval.sql");
  const code = sql.replace(/--.*$/gm, "");
  assert.match(code, /add column if not exists approval text not null default 'pending'/);
  assert.match(code, /check \(approval in \('pending', 'approved', 'not_approved'\)\)/);
  assert.match(code, /enable row level security/);
  assert.doesNotMatch(code, /create (table|policy|role|function)|drop (table|policy|function)|\broles\b|grant |insert into|update public|delete from/i);
  const undo = await read("supabase/rollback/0044_signup_approval_undo.sql");
  assert.match(undo, /drop column if exists approval;/);
});

test("the dashboard shows the decision once there is one, else the work status in plain words", () => {
  const t = (status, approval) => S.signupStatusOf({ status, approval }).text;
  assert.equal(t("done", "approved"), "Approved");
  assert.equal(t("new", "approved"), "Approved", "the decision wins over the work status");
  assert.equal(t("contacted", "not_approved"), "Not approved");
  assert.equal(t("done", "pending"), "Reviewed. Waiting for the final decision.");
  assert.equal(t("new", undefined), "Received. Waiting for our team to review it.");
  assert.equal(t("weird", "weird"), "Received. Waiting for our team to review it.");
  assert.equal(S.asApproval("approved"), "approved");
  assert.equal(S.asApproval("yes"), "pending");
  assert.ok(!Object.values(S.SIGNUP_STATUS).some((s) => /Reviewed by our team\.$/.test(s.text)));
  // Only the four role sign-ups get a decision in the inbox.
  assert.ok(S.isRoleSignup("affiliate", {}));
  assert.ok(S.isRoleSignup("fulfillment-waitlist", { role: "Both" }));
  assert.ok(!S.isRoleSignup("fulfillment-waitlist", { role: "Business owner" }));
  assert.ok(!S.isRoleSignup("contact", {}));
});

test("Form inbox: admins set the decision; it is stamped with who and when, and only admins can do it", async () => {
  const act = await read("src/app/admin/actions.ts");
  const fn = act.slice(act.indexOf("export async function setSubmissionStatus"), act.indexOf("export async function setRealEstateStatus"));
  assert.match(fn, /adminContext\(\["super_admin", "admin"\]\)/);
  assert.match(fn, /APPROVALS as string\[\]\)\.includes\(approval\)/);
  assert.match(fn, /approval_by: approval === "pending" \? null : ctx\.user\.id/);
  const page = await read("src/app/admin/submissions/page.tsx");
  assert.match(page, /name="approval"/);
  assert.match(page, /isRoleSignup\(r\.type, r\.data\)/);
  assert.doesNotMatch(page, /<button[^>]*name=/, "no named submit buttons next to the id field");
});

test("details shown back are only the member's own answers, cut to a safe length", () => {
  const d = S.signupDetails({ topics: "x".repeat(400), notes: "internal", city: "Pasig", ip_hash: "abc" });
  assert.deepEqual(d.map(([k]) => k), ["Topics", "City"]);
  assert.ok(d[0][1].length <= 160);
});

test("My Business Pages shows once: in My Workspaces for business owners, in My FLAME Workspace for everyone else", () => {
  const owner = M.roleLinks({ ...NONE, ownsBusiness: true });
  const ownerWs = M.workspaceLinksFor(owner).map((l) => l.href);
  assert.ok(owner.some((l) => l.href === "/account/business"));
  assert.ok(!ownerWs.includes("/account/business"), "not repeated for business owners");
  const member = M.roleLinks(NONE);
  assert.ok(M.workspaceLinksFor(member).some((l) => l.href === "/account/business"), "members without a business keep their way in");
  assert.deepEqual(M.workspaceLinksFor(member).map((l) => l.href), M.WORKSPACE_LINKS.map((l) => l.href), "nothing else changes");
  // Only that one row is ever removed, whatever workspaces a member has.
  const all = M.roleLinks({ roles: ["super_admin", "chapter_tester"], accredited: true, categories: ["toll_manufacturer"], ownsBusiness: true, signups: ["affiliate"] });
  assert.deepEqual(M.WORKSPACE_LINKS.length - M.workspaceLinksFor(all).length, 1);
});

test("the phone menu draws My FLAME Workspace through the no-repeat list", async () => {
  const body = await read("src/components/MobileMenuBody.tsx");
  assert.match(body, /group\("workspace", "My FLAME Workspace", workspaceLinksFor\(member\.roleLinks\)\.map/);
  assert.doesNotMatch(body, /WORKSPACE_LINKS/);
  const data = await read("src/lib/member-shell-data.ts");
  assert.match(data, /signups: signupKeys\(signups\)/);
  assert.match(data, /mySignups\(user\.id, user\.email \?\? null, !!user\.email_confirmed_at\)\.catch\(\(\) => \[\]\)/);
});
