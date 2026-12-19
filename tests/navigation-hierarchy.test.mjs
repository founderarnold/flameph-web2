// Navigation hierarchy (owner, 29 Nov 2026): the approved 11 top-level menu items, menu metadata (icons, descriptions,
// access, membership tiers, roles, status, search words), and every menu link checked against a real page and that
// page's own sign-in guard. The computer header menus must not change.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = async (p) => (await readFile(new URL(`../${p}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");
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
const S = await import(await load("src/lib/site-search.ts"));
const body = await read("src/components/MobileMenuBody.tsx");
const authSrc = await read("src/lib/auth.ts");
const middleware = await read("src/middleware.ts");

/** Every role name the code knows (src/lib/auth.ts: Role and PARTNER_ROLES). */
const ROLES = new Set([...authSrc.match(/export type Role =([^;]+);/)[1].matchAll(/"([a-z_]+)"/g), ...authSrc.match(/PARTNER_ROLES = \[([^\]]+)\]/)[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));

// ---- Pages and their guards, read from src/app (route groups like (member) are not part of the address). ----
async function pages(dir = "src/app", segs = []) {
  const out = [];
  for (const e of await readdir(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })) {
    if (!e.isDirectory()) { if (e.name === "page.tsx") out.push({ segs, file: `${dir}/page.tsx` }); continue; }
    if (e.name === "api" || e.name.startsWith("_")) continue;
    out.push(...await pages(`${dir}/${e.name}`, /^\(.*\)$/.test(e.name) ? segs : [...segs, e.name]));
  }
  return out;
}
const PAGES = await pages();
const path = (h) => h.replace(/[?#].*$/, "").replace(/(.)\/$/, "$1") || "/";
function pageFor(href) {
  const parts = path(href).split("/").filter(Boolean);
  const exact = PAGES.find((p) => p.segs.length === parts.length && p.segs.every((s, i) => s === parts[i]));
  return exact ?? PAGES.find((p) => p.segs.length === parts.length && p.segs.every((s, i) => s === parts[i] || /^\[.+\]$/.test(s)));
}
/** What the page itself asks for: its own code and every layout above it, plus the sign-in step in src/middleware.ts. */
async function guardOf(href) {
  const page = pageFor(href);
  if (!page) return null;
  const dirs = page.file.split("/").slice(0, -1);
  let src = await read(page.file);
  for (let i = 2; i <= dirs.length; i++) { try { src += await read(`${dirs.slice(0, i).join("/")}/layout.tsx`); } catch {} }
  if (/requireStaff\(/.test(src)) return "restricted";
  const mwSignIn = /\^\\\/\(account\|admin\)/.test(middleware) && /^\/(account|admin)(\/|$)/.test(path(href));
  if (/requireUser\(/.test(src) || /redirect\([`"']\/login/.test(src) || mwSignIn) {
    // A role or accreditation check on top of sign-in (e.g. the partner pages) counts as restricted.
    return /accredited|isStaffRole|roles\.includes/.test(src) ? "member+check" : "member";
  }
  return "public";
}

const APPROVED = ["Home", "Business Opportunities", "Benefits & Free Tools", "Flagship Programs", "Learning & Training", "Community & Chapters",
  "Get Involved", "Partner With Us", "About FLAME PH", "Ecosystem Platforms", "Help & Support"];

test("the approved 11 top-level menu items, in the approved order", () => {
  assert.deepEqual(M.TOP_MENU.map((t) => t.label), APPROVED);
  assert.equal(M.TOP_MENU[0].key, "home");
});

test("every top-level item has an icon from the site's icon set and a description", () => {
  const iconMap = body.match(/const ICONS: Record<IconKey, [^{]+\{([^}]+)\}/)[1];
  for (const t of M.TOP_MENU) {
    assert.ok(new RegExp(`\\b${t.icon}: I\\.Icon`).test(iconMap), `${t.label}: icon ${t.icon} is drawn`);
    assert.ok(t.description && t.description.length > 10, `${t.label}: description`);
  }
  for (const s of M.SECTIONS) assert.ok(s.fil, `${s.label}: Filipino name`);
});

test("Home is the first row, one tap from the open menu; members go to their Home feed", () => {
  assert.equal(M.hrefFor(M.HOME_LINK, false), "/");
  assert.equal(M.hrefFor(M.HOME_LINK, true), "/home");
  assert.match(body, /data-menu-home/);
  // The Home row is drawn before every accordion.
  assert.ok(body.indexOf("data-menu-home") < body.indexOf('group("dashboards"'));
  assert.ok(body.indexOf("data-menu-home") < body.indexOf("SECTIONS.map"));
});

test("the phone menu draws the sections from the shared list, in the shared order; Ecosystem Platforms keeps its logos", () => {
  assert.match(body, /SECTIONS\.map\(\(s\) => \(\s*group\(s\.key/);
  assert.match(body, /s\.key === "ecosystem" \? platforms/);
  assert.match(body, /<PlatformList signedIn=\{signedIn\}/); // the shared switcher list (Phase 7) draws the logos
  // The old separate ecosystem block and the lone Help & Support row are gone (they are sections now).
  assert.doesNotMatch(body, /menu-eco-h/);
  assert.doesNotMatch(body, /label: "Help & Support", href: "\/contact"/);
});

test("metadata on every link is from the allowed values (access, tiers, roles, status, icon)", () => {
  const all = [...M.allMenuLinks().map((x) => x.link), ...M.ROLE_LINKS];
  const icons = new Set(M.TOP_MENU.map((t) => t.icon).concat(["chart", "id", "map", "home", "box"]));
  for (const l of all) {
    assert.ok(["public", "member", "restricted"].includes(l.access ?? "public"), `${l.label}: access`);
    assert.ok(["Live", "Beta", "Coming soon"].includes(l.status ?? "Live"), `${l.label}: status`);
    for (const t of l.tiers ?? []) assert.ok(M.TIERS.includes(t), `${l.label}: tier ${t}`);
    for (const r of [...(l.roles ?? []), ...(l.hideForRoles ?? [])]) assert.ok(ROLES.has(r), `${l.label}: role ${r} exists in src/lib/auth.ts`);
    if (l.icon) assert.ok(icons.has(l.icon), `${l.label}: icon ${l.icon}`);
    // A role list only makes sense on a restricted row, and a restricted row must say which roles open it.
    assert.equal((l.access ?? "public") === "restricted", !!(l.roles || l.accredited), `${l.label}: restricted <=> roles`);
  }
  assert.deepEqual([...M.TIERS], ["free", "starter", "micro", "neo", "pro", "champion"]);
});

test("every section link has a description and search words come with it", () => {
  for (const s of M.SECTIONS) for (const l of s.links) assert.ok(l.description, `${s.label} > ${l.label}: description`);
  for (const l of M.ROLE_LINKS) assert.ok(l.description, l.label);
});

test("route mapping: every internal menu link opens a real page, and its access matches the page's own guard", async () => {
  const rows = [...M.allMenuLinks(), ...M.ROLE_LINKS.map((link) => ({ link, section: "My Dashboards" }))];
  let checked = 0;
  for (const { link, section } of rows) {
    for (const [h, signedInOnly] of [[link.href, false], [link.memberHref, true]]) {
      if (!h || /^https?:/.test(h)) continue;
      if (h === "/directory") continue; // redirects to the directory on pages.flameph.org (next.config)
      if (h.startsWith("/sso/authorize?client=flamephpages&")) continue; // the Pages builder, signed in (route handler; tests/navigation-phase-8)
      const g = await guardOf(h);
      assert.ok(g, `${section} > ${link.label}: ${h} is not a page`);
      const want = signedInOnly ? "member" : link.access ?? "public";
      if (want === "public") assert.equal(g, "public", `${section} > ${link.label}: ${h} asks for sign-in; mark it access: "member"`);
      else if (want === "member") assert.ok(g === "member" || g === "member+check", `${section} > ${link.label}: ${h} is ${g}, not members-only`);
      else assert.ok(g === "restricted" || g === "member+check", `${section} > ${link.label}: ${h} is ${g}, not role-checked`);
      checked++;
    }
  }
  assert.ok(checked > 80, `checked ${checked} links`);
});

test("guards are the existing ones: /admin uses requireStaff, /account requireUser, partner dashboards check accreditation", async () => {
  assert.equal(await guardOf("/admin"), "restricted");
  assert.equal(await guardOf("/admin/partners/commissions"), "restricted");
  assert.equal(await guardOf("/account/business"), "member");
  assert.equal(await guardOf("/partner-us/offers"), "member+check");
  assert.equal(await guardOf("/pos"), "public");
});

test("dashboards: every role still opens the shortcuts it had before; Phase 5 only adds partner and business workspaces", () => {
  // The rules as they were written before Phase 5 (src/lib/mobile-menu.ts roleLinks, Phase 1), plus the Phase 5
  // workspaces (1 Dec 2026): the other accredited-partner pages, FLAME Signature for toll manufacturers, and
  // My Business Pages for members who own a business. Every combination of the 8 roles, accreditation and business.
  const expected = ({ roles, accredited, categories, ownsBusiness }) => {
    const has = (r) => roles.includes(r);
    const admin = has("super_admin") || has("admin");
    const out = [];
    if (admin || has("editor") || has("chapter_leader")) out.push("/admin");
    if (admin || has("chapter_leader")) out.push("/admin/moderation");
    if (admin || has("national_reviewer") || has("chapter_coordinator")) out.push("/admin/partners");
    if (has("finance") && !admin) out.push("/admin/partners/commissions");
    if (accredited) out.push("/partner-us/offers");
    if (accredited && categories.includes("toll_manufacturer")) out.push("/partner-us/signature");
    if (accredited) out.push("/partner-us/commissions", "/partner-us/contracts", "/partner-us/territories");
    if (has("chapter_tester")) out.push("/partner-us/samples");
    if (ownsBusiness) out.push("/account/business");
    return out;
  };
  const roles = [...ROLES];
  assert.equal(roles.length, 8);
  const cats = [[], ["supplier"], ["toll_manufacturer"], ["supplier", "service_provider", "toll_manufacturer"]];
  for (let mask = 0; mask < 1 << roles.length; mask++) for (const accredited of [false, true]) for (const categories of cats) for (const ownsBusiness of [false, true]) {
    const mine = roles.filter((_, i) => mask & (1 << i));
    const info = { roles: mine, accredited, categories, ownsBusiness };
    assert.deepEqual(M.roleLinks(info).map((l) => l.href), expected(info), JSON.stringify(info));
  }
});

test("restricted rows never show to visitors or to members without the role", () => {
  const admin = M.ROLE_LINKS.find((l) => l.href === "/admin");
  assert.equal(M.visibleTo(admin, false), false);
  assert.equal(M.visibleTo(admin, true, { roles: [], accredited: false }), false);
  assert.equal(M.visibleTo(admin, true, { roles: ["editor"], accredited: false }), true);
  const offers = M.ROLE_LINKS.find((l) => l.href === "/partner-us/offers");
  assert.equal(M.visibleTo(offers, true, { roles: ["admin"], accredited: false }), false);
  assert.equal(M.visibleTo(offers, true, { roles: [], accredited: true }), true);
  const privacy = M.SECTIONS.find((s) => s.key === "help").links.find((l) => l.href === "/account/privacy");
  assert.equal(M.visibleTo(privacy, false), false);
  assert.equal(M.visibleTo(privacy, true), true);
});

test("duplicates consolidated, no page deleted: Contact lives in Help & Support; About keeps Terms and Privacy", () => {
  const sec = (k) => M.SECTIONS.find((s) => s.key === k).links.map((l) => l.href);
  assert.ok(sec("help").includes("/contact"));
  assert.ok(!sec("about").includes("/contact"));
  assert.ok(sec("partners").includes("/contact"), "Contact Partnership Team stays with partnerships");
  for (const h of ["/legal/terms", "/legal/privacy"]) assert.ok(sec("about").includes(h), h);
  assert.ok(sec("help").includes("/membership/terms"));
  assert.ok(sec("help").includes("/more"));
  // Every page that was in a phone section before is still in one.
  const before = ["/explore", "/opportunities", "/real-estate-for-msmes", "/get-involved/affiliate", "/benefits", "/pos", "/bizconsult-ai",
    "/account/business", "/business-calculators", "/resources", "/membership/more-benefits", "/deals", "/fulfillment", "/workshops",
    "/trainings-webinars", "/manager-ceo-training", "/ridesafe", "/academy", "/expos-summits", "/about/mentors", "/negosyo-talks", "/news",
    "/chapters", "/forum", "/about/chapters", "/get-involved/chapter-builder", "/get-involved/nominate", "/groups", "/friends", "/members",
    "/get-involved", "/volunteering", "/get-involved/mentor", "/get-involved/resource-speaker", "/get-involved/professional-services", "/partners",
    "/partner-us", "/get-involved/partner", "/get-involved/workshop-partner", "/get-involved/sponsor-event", "/get-involved/sponsor-community",
    "/get-involved/poverty-alleviation", "/contact", "/about", "/programs-ecosystem", "/about/founders", "/about/team", "/about/partners",
    "/impact", "/awards", "/legal/terms", "/legal/privacy", "/membership/terms"];
  const now = new Set(M.SECTIONS.flatMap((s) => s.links.map((l) => path(l.href))));
  for (const h of before) assert.ok(now.has(h), `${h} is still in the menu`);
});

test("statuses only where the page shows them (everything else is Live)", () => {
  const flagged = M.SECTIONS.flatMap((s) => s.links).filter((l) => (l.status ?? "Live") !== "Live").map((l) => [l.href, l.status]);
  assert.deepEqual(flagged, [["/fulfillment", "Coming soon"], ["/trainings-webinars", "Beta"], ["/ridesafe", "Beta"]]);
});

test("no page asks for a membership tier yet, so no menu row is limited to one", () => {
  for (const { link } of M.allMenuLinks()) assert.equal(link.tiers, undefined, link.label);
});

test("menu search: platforms and help are searchable, with their section; members-only help rows stay hidden from visitors", () => {
  const mp = S.searchSite("marketplaceph", 12, { signedIn: false });
  assert.ok(mp.some((r) => r.section === "Ecosystem Platforms" || /MarketplacePH/.test(r.title)));
  assert.ok(S.searchSite("tulong", 12, { signedIn: false }).some((r) => r.href === "/contact"));
  assert.ok(!S.searchSite("privacy data", 50, { signedIn: false }).some((r) => r.href === "/account/privacy"));
  assert.ok(S.searchSite("privacy data", 50, { signedIn: true }).some((r) => r.href === "/account/privacy"));
});

test("computer header menus are exactly as before (nav.json unchanged)", async () => {
  const sha = createHash("sha256").update(await read("src/content/nav.json")).digest("hex");
  // nav.json as on main after Phase 2 (PR #66). If the owner approves a desktop change, update this on purpose.
  assert.equal(sha, "708f12967ce13775c1abcc196f8de19d08f1622f6f9a13c3b7766ea749c65c48");
});
