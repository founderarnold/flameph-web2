// Admin menu navigation and search (owner request 14 Dec 2026): one list of every admin page (src/lib/admin/menu.ts),
// grouped by job, with a search box that runs in the browser, "waiting" numbers for admins, and the same role rules as
// each page's own server check.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const cache = new Map();
async function load(p) {
  if (cache.has(p)) return cache.get(p);
  let file = p, src;
  for (const ext of ["", ".ts", ".tsx", ".json"]) { try { src = await read(p + ext); file = p + ext; break; } catch {} }
  let js;
  if (file.endsWith(".json")) js = `export default ${src};`;
  else {
    js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.Preserve } }).outputText;
    for (const m of [...js.matchAll(/from "(@\/[^"]+)"/g)]) js = js.replace(`"${m[1]}"`, `"${await load(m[1].replace("@/", "src/"))}"`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
  cache.set(p, url);
  return url;
}
const M = await import(await load("src/lib/admin/menu.ts"));
const F = await import(await load("src/lib/admin/menu-find.ts"));
const items = M.ADMIN_MENU.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })));
const index = (roles) => M.adminMenuFor(roles).flatMap((g) => g.items.map((i) => F.indexEntry({ label: i.label, href: i.href, hint: i.hint, group: g.label, searchOnly: i.searchOnly }, i.keywords)));
const find = (roles, q) => F.searchAdmin(index(roles), q);

async function adminPages(folder = new URL("../src/app/admin/", import.meta.url), parts = []) {
  const pages = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.isDirectory()) pages.push(...await adminPages(new URL(`${entry.name}/`, folder), [...parts, entry.name]));
    else if (entry.name === "page.tsx") pages.push(`/admin${parts.length ? `/${parts.join("/")}` : ""}`);
  }
  return pages;
}

test("every admin page (without an id in its address) is in the menu list", async () => {
  const pages = (await adminPages())
    .filter((p) => !p.includes("[") || p === "/admin/content/[table]" || p === "/admin/real-estate/[section]");
  const hrefs = new Set(items.map((i) => i.href.split("?")[0]));
  for (const p of pages) {
    if (p === "/admin/content/[table]") { assert.ok([...hrefs].some((h) => h.startsWith("/admin/content/")), p); continue; }
    if (p === "/admin/real-estate/[section]") { for (const s of ["properties", "referrals", "careers"]) assert.ok(hrefs.has(`/admin/real-estate/${s}`), s); continue; }
    assert.ok(hrefs.has(p), `${p} is missing from src/lib/admin/menu.ts`);
  }
});

test("every page that was in the old menu is still in the side menu (not search only)", () => {
  const visible = new Set(items.filter((i) => !i.searchOnly).map((i) => i.href));
  for (const h of ["/admin", "/admin/design-system", "/admin/partners", "/admin/partners/offers", "/admin/partners/offers?kind=service", "/admin/partners/offers?kind=manufacturer",
    "/admin/partners/signature", "/admin/partners/territories", "/admin/partners/commissions", "/admin/partners/samples", "/admin/partners/complaints", "/admin/partners/penalties",
    "/admin/partners/sanctions", "/admin/partners/contracts", "/admin/moderation", "/admin/moderation/log", "/admin/records", "/admin/investors", "/admin/privacy", "/admin/release",
    "/admin/moderation/appeals", "/admin/moderation/policy", "/admin/submissions", "/admin/real-estate", "/admin/real-estate/properties", "/admin/real-estate/referrals",
    "/admin/real-estate/careers", "/admin/members", "/admin/directory", "/admin/ai", "/admin/settings", "/admin/workshops", "/admin/sponsors", "/admin/workshop-gallery"])
    assert.ok(visible.has(h), h);
});

test("rows follow the roles the pages check", async () => {
  const hrefsFor = (roles) => new Set(M.adminMenuFor(roles).flatMap((g) => g.items.map((i) => i.href)));
  const finance = hrefsFor(["finance"]);
  assert.ok(finance.has("/admin/partners/commissions") && finance.has("/admin/partners/penalties"));
  assert.ok(!finance.has("/admin/partners") && !finance.has("/admin/partners/offers") && !finance.has("/admin/submissions") && !finance.has("/admin"));
  const coordinator = hrefsFor(["chapter_coordinator"]);
  assert.deepEqual([...coordinator].sort(), ["/admin/partners", "/admin/partners/samples"]);
  const leader = hrefsFor(["chapter_leader"]);
  for (const h of ["/admin", "/admin/moderation", "/admin/workshops", "/admin/sponsors", "/admin/content/events", "/admin/content/chapters"]) assert.ok(leader.has(h), h);
  for (const h of ["/admin/members", "/admin/settings", "/admin/submissions", "/admin/moderation/appeals", "/admin/sponsors/campaigns"]) assert.ok(!leader.has(h), h);
  const admin = hrefsFor(["admin"]);
  assert.ok(admin.has("/admin/settings") && !admin.has("/admin/moderation/appeals") && !admin.has("/admin/partners/commissions/new"));
  assert.ok(hrefsFor(["super_admin"]).has("/admin/moderation/appeals"));
  // Same roles as the page guards, for pages that use adminContext([...]).
  for (const i of items.filter((x) => !x.href.includes("?") && !x.href.startsWith("/admin/content/") && !x.href.startsWith("/admin/real-estate/"))) {
    const src = await read(`src/app${i.href}/page.tsx`).catch(() => null);
    const m = src?.match(/adminContext\((\[[^\]]*\])\)/);
    if (!m) continue;
    const guard = JSON.parse(m[1]).sort();
    assert.deepEqual([...i.roles].sort(), guard, `${i.href} roles differ from its page check`);
  }
});

test("search finds pages by plain English and Filipino words, all in the browser", async () => {
  const founder = ["super_admin"];
  assert.equal(find(founder, "inbox")[0].href, "/admin/submissions");
  assert.equal(find(founder, "applications")[0].label.startsWith("Form inbox") || find(founder, "applications").some((r) => r.href === "/admin/partners"), true);
  assert.ok(find(founder, "aplikasyon").some((r) => r.href === "/admin/submissions"));
  assert.ok(find(founder, "tanong").some((r) => r.href === "/admin/submissions"));
  assert.equal(find(founder, "commis")[0].href, "/admin/partners/commissions");
  assert.equal(find(founder, "kiosk")[0].href, "/admin/sponsors/kiosks");
  assert.equal(find(founder, "switches")[0].href, "/admin/settings");
  assert.ok(find(founder, "chapter builder").some((r) => r.href === "/admin/submissions?type=chapter-builder"));
  assert.ok(find(founder, "payouts").some((r) => r.href === "/admin/partners/commissions/payouts"));
  assert.ok(find(founder, "PROPERTY  inquiries")[0].href === "/admin/real-estate/properties");
  assert.deepEqual(find(founder, "zzzz"), []);
  assert.deepEqual(find(founder, "   "), []);
  // A finance user never finds admin-only pages.
  assert.ok(!find(["finance"], "inbox").length);
  const src = await read("src/lib/admin/menu-find.ts") + await read("src/components/admin/AdminMenu.tsx");
  assert.doesNotMatch(src, /supabase|fetch\(/i, "search calls nothing while typing");
});

test("the page you are on is highlighted, deeper pages highlight their main row", () => {
  const rows = items.filter((i) => !i.searchOnly).map((i) => ({ label: i.label, href: i.href, group: i.group }));
  assert.equal(F.currentHref(rows, "/admin"), "/admin");
  assert.equal(F.currentHref(rows, "/admin/partners/commissions/payouts/123"), "/admin/partners/commissions");
  assert.equal(F.currentHref(rows, "/admin/partners/abc-123"), "/admin/partners");
  assert.equal(F.currentHref(rows, "/admin/sponsors/campaigns/9"), "/admin/sponsors/campaigns");
});

test("layout counts waiting items for admins only and the menu has search, shortcut, recent and waiting badges", async () => {
  const layout = await read("src/app/admin/layout.tsx");
  assert.match(layout, /const counts = isAdmin \? await waitingCounts/);
  assert.match(layout, /Promise\.allSettled/);
  const menu = await read("src/components/admin/AdminMenu.tsx");
  assert.match(menu, /Search admin pages/);
  assert.match(menu, /e\.key === "k" && \(e\.ctrlKey \|\| e\.metaKey\)/);
  assert.match(menu, /Recently opened/);
  assert.match(menu, /count-badge/);
  assert.match(menu, /aria-current=\{current \? "page" : undefined\}/);
});
