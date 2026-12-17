// Navigation Phase 8 (owner, 6 Dec 2026): the phone bottom bar, the Create (+) sheet with the owner's six actions,
// active-tab highlighting, safe areas, and keeping the bar off forms, dialogs and the on-screen keyboard.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { pageRoutes } from "../scripts/check-more-sitemap.mjs";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const cache = new Map();
async function load(p) {
  if (cache.has(p)) return cache.get(p);
  let file = p, src;
  for (const ext of ["", ".ts"]) { try { src = await read(p + ext); file = p + ext; break; } catch {} }
  let js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const m of [...js.matchAll(/from "(@\/[^"]+)"/g)]) js = js.replace(`"${m[1]}"`, `"${await load(m[1].replace("@/", "src/"))}"`);
  const url = `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
  cache.set(p, url);
  return url;
}
const M = await import(await load("src/lib/mobile-menu.ts"));
const shell = await import(await load("src/lib/member-shell.ts"));
const routes = new Set(await pageRoutes());
const bar = await read("src/components/shell/MemberTabsNav.tsx");
const sheet = await read("src/components/shell/CreateSheet.tsx");

test("the owner's tabs: visitors Home | Explore | Join Free | Free Tools | Menu, members NegosyoDepot | MarketplacePH | Create | Workspace | Home", () => {
  assert.deepEqual(shell.VISITOR_TABS.map((t) => t.label), ["Home", "Explore", "Join Free", "Free Tools", "Menu"]);
  assert.deepEqual(shell.TABS.map((t) => t.label), ["NegosyoDepot", "MarketplacePH", "Create", "Workspace", "Home"]);
  // Existing destinations only: Explore is the existing discovery page, Free Tools the free benefits and tools page.
  // NegosyoDepot and MarketplacePH go through the existing /go screen.
  for (const t of [...shell.TABS, ...shell.VISITOR_TABS]) if (t.href) assert.ok(routes.has(t.app ? "/go/[app]" : t.href) || routes.has(t.href), t.href);
  assert.equal(shell.VISITOR_TABS[1].href, "/explore");
  assert.equal(shell.VISITOR_TABS[3].href, "/benefits");
});

test("Create (+): the owner's six actions in order, plus Start a Group Order, all existing pages", async () => {
  assert.deepEqual(M.CREATE_ACTIONS.map((a) => a.label).slice(0, 6), [
    "Post a Product", "Create a Business Page", "Post a Community Update", "Request Professional Assistance", "Post a Job", "Create a Business Listing",
  ]);
  assert.equal(M.CREATE_ACTIONS[6].label, "Start a Group Order");
  for (const a of M.CREATE_ACTIONS) {
    assert.equal(a.access, "member", a.label);
    assert.ok(a.text && a.icon, `${a.label}: text and icon`);
    if (/^https?:/.test(a.href)) assert.match(a.href, /^https:\/\/www\.marketplaceph\.com\/(sell\/new|jobs\/post)$/, `${a.label}: products and jobs stay on MarketplacePH`);
    else if (a.href.startsWith("/sso/")) continue;
    else assert.ok(routes.has(a.href), `${a.label}: ${a.href} is a page`);
  }
  // The business page opens the existing mini-website builder (Pages), signed in: same address as builderHref("/build").
  const mini = await read("src/lib/minisites.ts");
  assert.match(mini, /builderHref = \(next: "\/dashboard" \| "\/build" \| "\/dashboard\/leads" = "\/dashboard"\) =>\s*`\/sso\/authorize\?client=\$\{PAGES_CLIENT\}&return=\$\{encodeURIComponent\(PAGES_ORIGIN \+ next\)\}`/);
  assert.equal(M.CREATE_ACTIONS[1].href, `/sso/authorize?client=flamephpages&return=${encodeURIComponent("https://pages.flameph.org/build")}`);
  // Nothing of MarketplacePH is copied: those two go through the existing /go screen and are labelled.
  assert.match(sheet, /a\.external \? viaGo\(a\.href, a\.label\) : a\.href/);
  assert.match(sheet, />MarketplacePH<\/span>/);
});

test("Group Order, Fulfillment and Flame POS stay one tap away from Create and from Menu", async () => {
  assert.match(sheet, /QUICK_SHORTCUTS\.map/);
  assert.match(sheet, /aria-label="Quick access"/);
  assert.match(await read("src/components/MobileMenuBody.tsx"), /QUICK_SHORTCUTS\.map/);
});

test("active tab: each tab lights up on the pages behind it", () => {
  const m = (p) => shell.activeTab(p)?.key ?? null;
  assert.equal(m("/home"), "home");
  for (const p of ["/workspace", "/workspace/calculators", "/account", "/account/profile", "/requests", "/requests/abc", "/records"]) assert.equal(m(p), "workspace", p);
  assert.equal(m("/workspace/inbox"), "workspace"); // 16 Dec 2026: the inbox is part of Workspace now
  for (const p of ["/messages", "/messages/123"]) assert.equal(m(p), null, p); // Messages has its header button
  for (const p of ["/new-post", "/group-order/new", "/requests/new"]) assert.equal(m(p), "create", p);
  for (const p of ["/group-order", "/m/academy", "/accounts", "/news"]) assert.equal(m(p), null, p);
  const v = (p) => shell.activeVisitorTab(p)?.key ?? null;
  assert.equal(v("/"), "home");
  for (const p of ["/explore", "/start"]) assert.equal(v(p), "explore", p);
  for (const p of ["/join", "/login"]) assert.equal(v(p), "join", p);
  for (const p of ["/benefits", "/business-calculators", "/calculators/loan"]) assert.equal(v(p), "tools", p);
  assert.equal(v("/news"), null);
  // Shown with colour AND a bar on top, and announced (aria-current).
  assert.match(bar, /before:bg-primary/);
  assert.match(bar, /aria-current=\{active \? "page" : undefined\}/);
});

test("safe areas: the phone reports them (viewport-fit=cover) and the bar, sheet and page keep clear", async () => {
  assert.match(await read("src/app/layout.tsx"), /viewportFit: "cover"/);
  assert.match(bar, /paddingBottom: "env\(safe-area-inset-bottom\)", paddingLeft: "env\(safe-area-inset-left\)", paddingRight: "env\(safe-area-inset-right\)"/);
  assert.match(sheet, /paddingBottom: "calc\(1rem \+ env\(safe-area-inset-bottom\)\)"/);
  const css = await read("src/app/globals.css");
  assert.match(css, /--bottom-bar: calc\(3\.5rem \+ 1px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /@media \(min-width: 768px\) \{ :root \{ --bottom-bar: 0px; \} \}/);
  assert.match(css, /scroll-padding-bottom: calc\(var\(--bottom-bar\) \+ 0\.75rem\)/, "a focused field is never scrolled under the bar");
  assert.match(await read("src/components/Footer.tsx"), /pb-\[calc\(var\(--bottom-bar\)\+2\.5rem\)\] md:pb-0/);
  assert.match(await read("src/components/listing/BusinessProfile.tsx"), /bottom-\[var\(--bottom-bar\)\] z-30/);
});

test("no overlap with typing or dialogs: the bar slides away while typing; dialogs sit above it", () => {
  assert.match(bar, /touch\.matches && typesText\(document\.activeElement\) && keyboard/);
  assert.match(bar, /seen < tallest - 120/, "only when the keyboard is really up, not for a field that is merely focused");
  assert.match(bar, /inert=\{typing \|\| undefined\}/);
  assert.match(bar, /typing \? "translate-y-full" : ""/);
  assert.match(bar, /z-40/);
  assert.match(sheet, /fixed inset-0 z-50/);
});
