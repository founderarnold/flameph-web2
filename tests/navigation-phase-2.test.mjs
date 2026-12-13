// Navigation Phase 2 (owner GO 29 Nov 2026): one shared menu list for phones and computers, a shorter phone menu,
// duplicates removed, the phone header's extra Inbox icon removed, Account menu and search fixes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { desktopMenusFromCode } from "../scripts/build-nav.mjs";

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
const S = await import(await load("src/lib/site-search.ts"));
const nav = JSON.parse(await read("src/content/nav.json"));
const body = await read("src/components/MobileMenuBody.tsx");
const header = await read("src/components/Header.tsx");
const account = await read("src/components/AccountMenu.tsx");

test("one list: nav.json is exactly what the shared menu list builds (run node scripts/build-nav.mjs)", async () => {
  assert.deepEqual(nav, await desktopMenusFromCode());
  assert.deepEqual(nav, M.desktopMenus());
});

test("every computer-menu link is also in the phone menu (or a listed computer extra)", () => {
  const phone = new Set(M.allMenuLinks().map(({ link }) => link.href));
  const extras = new Set(Object.values(M.DESK_EXTRAS).flat().map((l) => l.href));
  for (const g of nav) for (const i of g.items) assert.ok(phone.has(i.href) || extras.has(i.href), `${g.label} > ${i.label}`);
});

test("no page is listed twice inside one phone section or one computer menu", () => {
  for (const s of M.SECTIONS) {
    const hrefs = s.links.map((l) => l.href);
    assert.equal(new Set(hrefs).size, hrefs.length, s.label);
  }
  for (const g of nav) {
    const hrefs = g.items.map((i) => i.href);
    assert.equal(new Set(hrefs).size, hrefs.length, g.label);
  }
});

// Phase 3 (owner, 29 Nov 2026) asked for group ordering under the Reduce Expenses goal tile, which opens only on a tap.
test("Group Order: shortcut + Flagship Programs, plus the Reduce Expenses goal list (closed until tapped)", () => {
  const rows = M.allMenuLinks().filter(({ link }) => link.href === "/deals");
  assert.deepEqual(rows.map((r) => r.section).sort(), ["Flagship Programs", "Reduce Expenses", "Shortcuts"]);
});

test("members-only rows and the legal pages stay off the computer menus", () => {
  const desk = new Set(nav.flatMap((g) => g.items.map((i) => i.href)));
  for (const h of ["/groups", "/friends", "/members", "/legal/terms", "/legal/privacy", "/membership/terms"]) assert.ok(!desk.has(h), h);
  for (const h of ["/awards", "/manager-ceo-training", "/get-involved/workshop-partner"]) assert.ok(desk.has(h), `${h} now also on computers`);
});

// The 29 Nov 2026 hierarchy (owner) brings back one Home row at the top and puts My FLAME Workspace before the goals;
// see tests/navigation-hierarchy.test.mjs. Phase 3 (owner, 29 Nov 2026) moved the goals out of the list into four tiles
// above it (tests/mobile-menu-phase-3.test.mjs). The rest of the Phase 2 clean-up stays.
test("shorter phone menu: one Home row, goals in one place, dashboards before Workspace, My Profile and Settings buttons", () => {
  assert.equal(body.match(/HOME_LINK\.label/g)?.length, 1);
  assert.equal(body.match(/\{MENU_TITLE\}/g)?.length, 1, "the goals show once");
  assert.doesNotMatch(body, /group\("goals"/);
  assert.ok(body.indexOf('group("dashboards"') < body.indexOf('group("workspace"'));
  assert.match(body, /href="\/account\/profile"[^>]*>My Profile</);
  assert.match(body, /href="\/account\/settings"[^>]*>Account settings</); // "Account settings" since mobile menu Phase 4 (owner, 1 Dec 2026)
  assert.doesNotMatch(body, /Profile &amp; settings/);
});

test("phone header: Inbox icon only from 768px up (the Inbox tab shows the count on phones)", () => {
  assert.match(header, /data-shell="inbox"[^]*?className="btn btn-ghost relative hidden h-11 w-11 p-0 md:inline-flex"/);
});

test("computer Account menu matches the new tabs and Create", () => {
  for (const h of ['"/workspace"', '"/workspace/inbox"', '"/new-post"', '"/group-order/new"', '"/more"']) assert.ok(account.includes(`href: ${h}`), h);
  assert.doesNotMatch(account, /label: "Flame POS"|label: "Fulfillment"/);
});

test("search sends members to the member Group Order page and never lists one address twice", () => {
  const member = S.searchSite("group order", 50, { signedIn: true });
  const visitor = S.searchSite("group order", 50, { signedIn: false });
  assert.ok(member.some((r) => r.href === "/group-order"));
  assert.ok(!member.some((r) => r.href === "/deals" && r.title === "Group Order"));
  assert.ok(visitor.some((r) => r.href === "/deals"));
  assert.ok(!visitor.some((r) => r.href === "/group-order"));
  for (const list of [member, visitor]) assert.equal(new Set(list.map((r) => r.href)).size, list.length);
});
