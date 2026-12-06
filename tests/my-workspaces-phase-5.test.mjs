// Mobile menu Phase 5 (1 Dec 2026): My Workspaces. The menu shows only the dashboards a member's APPROVED roles open,
// read from what the database already records (roles table, partner_profiles accreditation and categories, business
// ownership). It never gives a role, and every dashboard keeps its own server check; RLS is unchanged (no migration).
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
const authSrc = await read("src/lib/auth.ts");
/** Every role name the code knows (src/lib/auth.ts: Role and PARTNER_ROLES), as in tests/navigation-hierarchy.test.mjs. */
const ROLES = [...new Set([...authSrc.match(/export type Role =([^;]+);/)[1].matchAll(/"([a-z_]+)"/g), ...authSrc.match(/PARTNER_ROLES = \[([^\]]+)\]/)[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]))];
const hrefs = (info) => M.roleLinks(info).map((l) => l.href);
const NONE = { roles: [], accredited: false, categories: [], ownsBusiness: false };

test("visitors and ordinary members see no workspace", () => {
  assert.deepEqual(M.roleLinks(NONE), []);
  for (const l of M.ROLE_LINKS) assert.equal(M.visibleTo(l, false, NONE) && l.access === "restricted", false, `${l.label} hidden from visitors`);
});

test("each approved role opens its own dashboards and nothing else", () => {
  const one = (r) => hrefs({ ...NONE, roles: [r] });
  assert.deepEqual(one("super_admin"), ["/admin", "/admin/moderation", "/admin/partners"]);
  assert.deepEqual(one("admin"), ["/admin", "/admin/moderation", "/admin/partners"]);
  assert.deepEqual(one("editor"), ["/admin"]);
  assert.deepEqual(one("chapter_leader"), ["/admin", "/admin/moderation"]);
  assert.deepEqual(one("chapter_coordinator"), ["/admin/partners"]);
  assert.deepEqual(one("national_reviewer"), ["/admin/partners"]);
  assert.deepEqual(one("finance"), ["/admin/partners/commissions"]);
  assert.deepEqual(one("chapter_tester"), ["/partner-us/samples"]);
  const partner = ["/partner-us/offers", "/partner-us/commissions", "/partner-us/contracts", "/partner-us/territories"];
  assert.deepEqual(hrefs({ ...NONE, accredited: true, categories: ["supplier"] }), partner);
  assert.deepEqual(hrefs({ ...NONE, accredited: true, categories: ["service_provider"] }), partner);
  assert.deepEqual(hrefs({ ...NONE, accredited: true, categories: ["toll_manufacturer"] }), ["/partner-us/offers", "/partner-us/signature", ...partner.slice(1)]);
  assert.deepEqual(hrefs({ ...NONE, ownsBusiness: true }), ["/account/business"]);
});

test("a partner that is NOT yet accredited (applied, sent back, rejected) gets no partner workspace, whatever its categories", () => {
  assert.deepEqual(hrefs({ ...NONE, accredited: false, categories: ["supplier", "service_provider", "toll_manufacturer"] }), []);
});

test("several approved roles: every dashboard they open, once each, with the roles that open it", () => {
  const info = { roles: ["chapter_leader", "finance", "chapter_tester"], accredited: true, categories: ["supplier", "toll_manufacturer"], ownsBusiness: true };
  const list = M.roleLinks(info);
  assert.deepEqual(list.map((l) => l.href), ["/admin", "/admin/moderation", "/admin/partners/commissions", "/partner-us/offers", "/partner-us/signature",
    "/partner-us/commissions", "/partner-us/contracts", "/partner-us/territories", "/partner-us/samples", "/account/business"]);
  assert.equal(new Set(list.map((l) => l.href)).size, list.length, "no repeats");
  const forWho = Object.fromEntries(list.map((l) => [l.href, l.forWho]));
  assert.equal(forWho["/admin"], "Chapter Leader");
  assert.equal(forWho["/admin/partners/commissions"], "Finance");
  assert.equal(forWho["/partner-us/offers"], "Accredited Supplier · Accredited Toll Manufacturer");
  assert.equal(forWho["/partner-us/signature"], "Accredited Toll Manufacturer");
  assert.equal(forWho["/account/business"], "MSME Brand Owner");
  // An admin who also holds finance uses the wider Partner Desk instead of a second commissions row.
  const both = hrefs({ ...NONE, roles: ["admin", "finance"] });
  assert.ok(both.includes("/admin/partners") && !both.includes("/admin/partners/commissions"));
  assert.equal(M.roleLinks({ ...NONE, roles: ["super_admin", "admin"] }).find((l) => l.href === "/admin").forWho, "Founder · Administrator");
});

test("only roles and categories that already exist: no new role, no new category", async () => {
  assert.deepEqual(Object.keys(M.ROLE_NAMES).sort(), [...ROLES].sort());
  const mig = await read("supabase/migrations/0031_partner_roles_applications.sql");
  const cats = mig.match(/categories <@ array\[([^\]]+)\]/)[1].match(/'([a-z_]+)'/g).map((s) => s.slice(1, -1));
  assert.deepEqual(Object.keys(M.CATEGORY_NAMES).sort(), cats.sort());
  for (const l of M.ROLE_LINKS) {
    for (const r of l.roles ?? []) assert.ok(ROLES.includes(r), `${l.label}: ${r}`);
    for (const c of l.categories ?? []) assert.ok(cats.includes(c), `${l.label}: ${c}`);
  }
});

test("the menu never grants anything: no database write and no role change in the menu code", async () => {
  for (const f of ["src/lib/mobile-menu.ts", "src/components/MobileMenuBody.tsx", "src/components/AccountMenu.tsx", "src/components/Header.tsx"]) {
    const src = await read(f);
    assert.doesNotMatch(src, /\.(insert|update|upsert|delete)\(|\.rpc\(|from\("roles"\)/, f);
  }
  const data = await read("src/lib/member-shell-data.ts");
  const menuFn = data.slice(data.indexOf("async function factsFromSession"));
  // Phase 9: the 60-second store reads the same rows with the server key, only for this member.
  const cacheFile = await read("src/lib/member-shell-cache.ts");
  assert.doesNotMatch(cacheFile, /\.(insert|update|upsert|delete)\(/, "the store only reads");
  assert.match(cacheFile, /from\("partner_profiles"\)\.select\("status, categories"\)\.eq\("user_id", userId\)/);
  assert.match(cacheFile, /from\("businesses"\)\.select\("verified, verification_status"\)\.eq\("owner_id", userId\)/);
  assert.doesNotMatch(menuFn, /\.(insert|update|upsert|delete)\(/, "menuMember only reads");
  assert.match(menuFn, /from\("partner_profiles"\)\.select\("status, categories"\)\.eq\("user_id", user\.id\)/);
  assert.match(menuFn, /from\("businesses"\)\.select\("id", \{ count: "exact", head: true \}\)\.eq\("owner_id", user\.id\)/);
  // Roles come from the signed-in session (getSession reads the roles table on the server), never from the browser.
  assert.match(data, /const \{ supabase, user, roles \} = await shellSession\(\);/);
});

test("phone menu and computer Account menu both show My Workspaces, only when there is one", async () => {
  const body = await read("src/components/MobileMenuBody.tsx");
  assert.match(body, /member && member\.roleLinks\.length > 0 && \(\s*group\("dashboards", "My Workspaces"/);
  assert.match(body, /row\(l, l\.forWho\)/);
  const acct = await read("src/components/AccountMenu.tsx");
  assert.match(acct, /workspaces\.length > 0 &&/);
  assert.match(acct, /My Workspaces/);
  assert.match(await read("src/app/layout.tsx"), /workspaces: menu\?\.roleLinks \?\? \[\]/);
});

// ---- Typing a dashboard address cannot get past the server: each page has its own guard. ----
async function pageSrc(href) {
  const parts = href.split("/").filter(Boolean);
  // Member app pages live in the (member) route group, which is not part of the address.
  let src;
  try { src = await read(`src/app/${parts.join("/")}/page.tsx`); } catch { src = await read(`src/app/(member)/${parts.join("/")}/page.tsx`); }
  for (let i = 1; i < parts.length; i++) { try { src += await read(`src/app/${parts.slice(0, i).join("/")}/layout.tsx`); } catch {} }
  return src;
}

test("every workspace page checks sign-in on the server, and the role or accreditation where it matters", async () => {
  for (const l of M.ROLE_LINKS) {
    const src = await pageSrc(l.href);
    assert.match(src, /requireUser\(|requireStaff\(|adminContext\(|requireModerator\(/, `${l.href}: server sign-in check`);
  }
  // Admin area: the layout lets in only members with a role; each page then asks for its own roles.
  const layout = await read("src/app/admin/layout.tsx");
  assert.match(layout, /await requireStaff\(ALL_ROLES\)/);
  assert.match(await read("src/lib/auth.ts"), /if \(!s\.roles\.some\(\(r\) => allowed\.includes\(r\)\)\) redirect\("\/account\?denied=1"\)/);
  assert.match(await read("src/app/admin/page.tsx"), /await adminContext\(\)/);
  assert.match(await read("src/app/admin/moderation/page.tsx"), /await requireModerator\("\/admin\/moderation"\)/);
  assert.match(await read("src/app/admin/partners/page.tsx"), /await adminContext\(ALL_ROLES\)/);
  assert.match(await read("src/app/admin/partners/commissions/page.tsx"), /adminContext\(\["super_admin", "admin", "national_reviewer", "finance"\]\)/);
  // Partner pages: sign-in, then the page itself checks accreditation (and category) before showing partner tools.
  for (const f of ["offers", "commissions", "territories"]) assert.match(await read(`src/app/partner-us/${f}/page.tsx`), /status === "accredited"/, f);
  assert.match(await read("src/app/partner-us/signature/page.tsx"), /status === "accredited" && \(prof\.categories as string\[\]\)\.includes\("toll_manufacturer"\)/);
  assert.match(await read("src/app/partner-us/contracts/page.tsx"), /\.eq\("partner_user_id", user\.id\)/);
  assert.match(await read("src/app/partner-us/samples/page.tsx"), /const tester = roles\.some/);
});
