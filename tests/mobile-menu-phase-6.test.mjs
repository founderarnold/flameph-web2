// Mobile menu Phase 6 (1 Dec 2026): search inside the phone menu. It searches the menu list in the code
// (src/lib/mobile-menu.ts): names, descriptions, categories and English/Filipino words. No database call while typing,
// no paid search service, and results follow the same visitor / member / approved-role rules as the menu.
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
const S = await import(await load("src/lib/menu-search.ts"));
const body = await read("src/components/MobileMenuBody.tsx");
const searchSrc = await read("src/lib/menu-search.ts");
const await_read_dialog = await read("src/components/shell/useDialog.ts").catch(() => read("src/components/shell/useDialog.tsx"));
// The homepage goal cards (EcosystemFrontDoor ACTIONS), read from the source as the menu passes them in.
const front = await read("src/components/EcosystemFrontDoor.tsx");
const CARDS = [...front.matchAll(/\{ title: "([^"]+)", text: "([^"]*)", href: "([^"]+)"(, external: true)?/g)].map((m) => ({ title: m[1], text: m[2], href: m[3], external: !!m[4] }));

const VISITOR = S.buildMenuIndex({ signedIn: false }, CARDS);
const MEMBER = S.buildMenuIndex({ signedIn: true, tier: "Free", roleLinks: [] }, CARDS);
const ADMIN_LINKS = M.roleLinks({ roles: ["admin"], accredited: false, categories: [], ownsBusiness: false });
const ADMIN = S.buildMenuIndex({ signedIn: true, tier: "Free", roleLinks: ADMIN_LINKS }, CARDS);
const find = (index, q, n = 20) => S.searchMenu(index, q, n).map((r) => r.href);

test("the goal cards were read", () => assert.ok(CARDS.length >= 28, `${CARDS.length} goal cards`));

test("the twelve owner keywords each find the right pages", () => {
  const expect = {
    puhunan: ["/opportunities", "https://www.negosyodepot.com/#/explore"],
    negosyo: ["https://www.negosyodepot.com/#/explore", "/explore"],
    trabaho: ["https://www.marketplaceph.com/jobs"],
    kita: ["/get-involved/affiliate"],
    benta: ["/pos", "https://www.marketplaceph.com/sell/new"],
    tipid: ["/deals"],
    libre: ["/benefits", "/pos"],
    supplier: ["https://www.negosyodepot.com/#/find", "/partner-us"],
    delivery: ["/fulfillment"],
    pos: ["/pos"],
    training: ["/academy", "/manager-ceo-training", "/workshops"],
    referral: ["/get-involved/affiliate"],
  };
  for (const [q, hrefs] of Object.entries(expect)) {
    const got = find(VISITOR, q);
    for (const h of hrefs) assert.ok(got.includes(h), `"${q}" finds ${h} (got ${got.join(", ")})`);
  }
  assert.equal(find(VISITOR, "pos")[0], "/pos", "POS: Free Basic POS comes first");
  assert.equal(find(VISITOR, "tipid")[0], "/deals", "tipid: Group Ordering comes first");
});

test("Filipino section names and descriptions are searched", () => {
  assert.ok(find(VISITOR, "makilahok").includes("/volunteering"), "Get Involved by its Filipino name");
  assert.ok(find(VISITOR, "roadside").includes("/ridesafe"), "a word only in the description");
  assert.ok(find(VISITOR, "learning training").includes("/academy"), "the category name");
});

test("case and extra spaces do not matter", () => {
  assert.deepEqual(find(VISITOR, "  TiPiD  "), find(VISITOR, "tipid"));
  assert.deepEqual(find(VISITOR, "group     order"), find(VISITOR, "Group Order"));
  assert.deepEqual(find(VISITOR, "\tfree\n tools "), find(VISITOR, "free tools"));
  assert.equal(S.normalize("  Benefits & Free  Tools "), "benefits free tools");
  assert.equal(S.normalize("Pañuelo"), "panuelo");
});

test("each result names the category it sits under", () => {
  const cats = new Set(["Menu", "Shortcuts", "Your shortcuts", "My FLAME Workspace", "My Workspaces", "Create (+)", ...M.SECTIONS.map((s) => s.label), ...M.GOAL_GROUPS.map((g) => `Goal: ${g.label}`)]);
  for (const q of ["pos", "puhunan", "training", "libre", "referral"]) {
    for (const r of S.searchMenu(MEMBER, q)) assert.ok(cats.has(r.parent), `${r.label}: "${r.parent}" is a menu category`);
  }
  const pos = S.searchMenu(VISITOR, "pos")[0];
  assert.equal(pos.parent, "Benefits & Free Tools", "a page is shown under its own menu section");
  assert.ok(pos.alsoIn.includes("Shortcuts"), "other places that list the page are named");
  // One result per page, except goal cards that share a general address (e.g. Buy / Sell / Pasalo a Business).
  const free = S.searchMenu(VISITOR, "free", 200).map((r) => `${r.href}|${r.label}`);
  assert.equal(new Set(free).size, free.length, "one result per page");
});

test("a short known word matches whole words only (POS is not Post)", () => {
  const got = S.searchMenu(MEMBER, "POS").map((r) => r.label);
  assert.ok(!got.some((l) => /\bpost/i.test(l)), `no Post rows: ${got.join(", ")}`);
  assert.ok(find(VISITOR, "sup").length > 0, "a partly typed word still finds pages");
});

test("visitors see public pages only; members also see member pages", () => {
  for (const q of ["referral", "messages", "profile", "post", "privacy", "my orders"]) {
    for (const r of S.searchMenu(VISITOR, q, 200)) {
      const all = [...M.allMenuLinks().map((x) => x.link), ...M.MEMBER_SHORTCUTS, ...CARDS.map((c) => ({ href: c.href }))].filter((l) => l.href === r.href || l.memberHref === r.href);
      assert.ok(all.some((l) => (l.who ?? "all") !== "member"), `visitor result ${r.href} ("${q}") is a public row`);
    }
  }
  assert.ok(!find(VISITOR, "referral").includes("/account/rewards"));
  assert.ok(find(MEMBER, "referral").includes("/account/rewards"));
  assert.ok(!find(VISITOR, "messages").includes("/messages"));
  assert.ok(find(MEMBER, "messages").includes("/messages"));
  // Members get the member address of the same feature.
  assert.ok(find(MEMBER, "tipid").includes("/group-order"));
  assert.ok(!find(MEMBER, "tipid").includes("/deals"));
});

test("dashboards show only for the approved roles that open them", () => {
  const restricted = new Set(M.ROLE_LINKS.map((l) => l.href));
  for (const q of ["admin", "partner", "commissions", "moderation", "samples", "territories", "dashboard", "contracts"]) {
    for (const h of find(VISITOR, q, 200)) assert.ok(!restricted.has(h) || h === "/account/business", `visitor: no ${h} for "${q}"`);
    for (const h of find(MEMBER, q, 200)) assert.ok(!restricted.has(h) || h === "/account/business", `plain member: no ${h} for "${q}"`);
  }
  assert.ok(find(ADMIN, "administration").includes("/admin"));
  assert.ok(find(ADMIN, "moderation").includes("/admin/moderation"));
  assert.ok(!find(ADMIN, "commissions").includes("/admin/partners/commissions"), "finance-only row stays hidden from admins");
  assert.equal(S.searchMenu(ADMIN, "administration")[0].parent, "My Workspaces");
  // No visitor can reach a dashboard through search, even with the row in hand.
  assert.deepEqual(find(S.buildMenuIndex({ signedIn: false, roleLinks: ADMIN_LINKS }, CARDS), "administration"), []);
});

test("rows limited to some tiers show only to those tiers", () => {
  const saved = M.SECTIONS[1].links.slice();
  // A pretend Pro-only row, removed again after the check.
  M.SECTIONS[1].links.push({ label: "Pro Tier Test Row", href: "/membership/more-benefits#pro-test", tiers: ["pro"] });
  try {
    assert.deepEqual(find(S.buildMenuIndex({ signedIn: true, tier: "Free" }, CARDS), "pro tier test row"), []);
    assert.ok(find(S.buildMenuIndex({ signedIn: true, tier: "Pro" }, CARDS), "pro tier test row").includes("/membership/more-benefits#pro-test"));
    assert.deepEqual(find(S.buildMenuIndex({ signedIn: false }, CARDS), "pro tier test row"), []);
  } finally { M.SECTIONS[1].links.splice(0, Infinity, ...saved); }
});

test("nothing found: empty list (the menu shows a helpful message)", () => {
  assert.deepEqual(find(VISITOR, "zzqxv"), []);
  assert.deepEqual(find(VISITOR, "   "), []);
  assert.deepEqual(find(VISITOR, "pos zzqxv"), [], "every word must match");
  assert.match(body, /data-no-results/);
  assert.match(body, /Walang nahanap/);
  assert.match(body, /Check the spelling/);
});

test("fast: the list is built once, each keystroke is well under a millisecond", () => {
  const t0 = performance.now();
  const index = S.buildMenuIndex({ signedIn: true, tier: "Free", roleLinks: ADMIN_LINKS }, CARDS);
  const build = performance.now() - t0;
  const words = ["p", "pu", "puh", "puhu", "puhunan", "t", "ti", "tip", "tipid", "training", "supplier delivery", "group order", "pos", "kita", "zzz"];
  const t1 = performance.now();
  for (let i = 0; i < 200; i++) for (const w of words) S.searchMenu(index, w);
  const each = (performance.now() - t1) / (200 * words.length);
  assert.ok(build < 50, `index built in ${build.toFixed(2)} ms`);
  assert.ok(each < 1, `one search takes ${each.toFixed(3)} ms`);
  console.log(`  menu search: index ${index.length} pages built in ${build.toFixed(2)} ms; one search ${each.toFixed(3)} ms`);
});

test("no database or paid service: search runs on the phone from the menu list", () => {
  for (const src of [searchSrc]) {
    assert.doesNotMatch(src, /supabase|fetch\(|https?:\/\/(?!www\.)/i, "menu-search.ts calls nothing");
  }
  assert.doesNotMatch(body, /site-search|supabase|fetch\(/, "the menu body does not load the site search list or call the database");
  assert.match(body, /buildMenuIndex\(/);
  assert.match(body, /useDeferredValue/);
});

test("accessible: label, clear button, Escape, result count read aloud", () => {
  assert.match(body, /<label htmlFor="menu-search"/);
  assert.match(body, /role="search"/);
  assert.match(body, /aria-label="Clear search"/);
  assert.match(body, /data-clear-search/);
  assert.match(body, /role="status"[^>]*data-result-count/);
  assert.match(body, /e\.key === "Escape" && query/);
  const dialog = await_read_dialog;
  assert.match(dialog, /if \(e\.defaultPrevented\) return;/, "the menu does not close while Escape clears the search");
});

test("the owner keywords are in the English/Filipino word list", () => {
  for (const k of ["puhunan", "negosyo", "trabaho", "kita", "benta", "tipid", "libre", "supplier", "delivery", "pos", "training", "referral"]) {
    assert.ok(M.SYNONYMS[k]?.length, `${k} has meanings`);
  }
});

test("results have unique keys on screen (pages sharing one address stay separate rows)", () => {
  for (const q of ["a", "business", "free", "sell"]) {
    const keys = S.searchMenu(MEMBER, q, 200).map((r) => `${r.href}|${r.label}`);
    assert.equal(new Set(keys).size, keys.length, `"${q}"`);
  }
  assert.match(body, /key=\{`\$\{r\.href\}\|\$\{r\.label\}`\}/);
});

test("sign-up dashboards (fulfillment hub, volunteer, speaker, affiliate) show only to those who signed up", () => {
  const info = { roles: [], accredited: false, categories: [], ownsBusiness: true, signups: ["fulfillment_hub", "volunteer_pro", "resource_speaker", "affiliate"] };
  const idx = S.buildMenuIndex({ signedIn: true, tier: "Free", roleLinks: M.roleLinks(info) }, CARDS);
  for (const [q, h] of [["hub", "/workspace/fulfillment-hub"], ["volunteer", "/workspace/volunteer"], ["speaker", "/workspace/speaker"], ["affiliate", "/workspace/affiliate"]]) {
    assert.ok(find(idx, q).includes(h), `${q} finds ${h}`);
    assert.ok(!find(MEMBER, q).includes(h), `plain member: no ${h}`);
    assert.ok(!find(VISITOR, q).includes(h), `visitor: no ${h}`);
  }
  // My Business Pages: one result, under My Workspaces, for a business owner.
  const biz = S.searchMenu(idx, "business pages", 50).filter((r) => r.href === "/account/business");
  assert.equal(biz.length, 1);
  assert.equal(biz[0].parent, "My Workspaces");
});
