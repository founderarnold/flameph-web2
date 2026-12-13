// Mobile menu Phase 3 (owner, 29 Nov 2026): "Ano ang gusto mong gawin?" goal tiles near the top of the phone menu.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import ts from "typescript";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");

/** Loads a src/ TypeScript module with its "@/..." imports (same loader as tests/navigation-phase-1). */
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
const body = await read("src/components/MobileMenuBody.tsx");
const door = await read("src/components/EcosystemFrontDoor.tsx");

test("heading and the four goals, in the owner's order, each with an icon", () => {
  assert.equal(M.MENU_TITLE, "Ano ang gusto mong gawin?");
  assert.deepEqual(M.GOAL_GROUPS.map((g) => g.label), ["Increase Sales", "Reduce Expenses", "Start a Business", "Earn Extra Income"]);
  for (const g of M.GOAL_GROUPS) assert.ok(g.icon, g.label);
  assert.equal(new Set(M.GOAL_GROUPS.map((g) => g.icon)).size, 4, "a different icon per goal");
});

test("two tiles per row, 48px or taller, above the menu sections and below the big shortcuts", () => {
  const tiles = body.slice(body.indexOf("data-menu-goals"), body.indexOf("data-menu-goals") + 1200);
  assert.match(tiles, /grid grid-cols-2 gap-2/);
  assert.match(body, /data-goal-tile=\{g\.key\}[\s\S]{0,80}min-h-14/);
  assert.match(body, /aria-expanded=\{isOpen\} aria-controls="menu-goal-list" data-goal-tile/);
  const at = body.indexOf("data-menu-goals");
  assert.ok(body.indexOf('aria-label="Shortcuts"') < at);
  assert.ok(at < body.indexOf("data-menu-home"));
  assert.ok(at < body.indexOf('group("workspace"'));
});

test("no new landing page: every goal row is an existing page or a homepage goal card", async () => {
  const titles = [...door.matchAll(/\{ title: "([^"]+)", text:/g)].map((m) => m[1]);
  for (const g of M.GOAL_GROUPS) for (const t of g.cards) assert.ok(titles.includes(t), `${t} is not a goal card`);
  for (const links of Object.values(M.GOAL_EXTRAS)) for (const l of links) {
    if (l.external) { assert.match(l.href, /^https:\/\//); continue; }
    for (const h of [l.href, l.memberHref].filter(Boolean)) {
      const p = h.split(/[?#]/)[0];
      const ok = await access(new URL(`../src/app${p}/page.tsx`, import.meta.url)).then(() => true, () =>
        access(new URL(`../src/app/(member)${p}/page.tsx`, import.meta.url)).then(() => true, () => false));
      assert.ok(ok, `no page for ${h}`);
    }
  }
  assert.deepEqual(Object.keys(M.GOAL_EXTRAS).sort(), M.GOAL_GROUPS.map((g) => g.key).sort());
});

test("each goal covers what the owner listed", () => {
  const hrefs = (k) => [...(M.GOAL_EXTRAS[k] ?? []).flatMap((l) => [l.href, l.memberHref]), ...M.GOAL_GROUPS.find((g) => g.key === k).cards.map((t) => door.match(new RegExp(`title: "${t}"[^}]*href: "([^"]+)"`))[1])];
  const sales = hrefs("goal-sales"), exp = hrefs("goal-expenses"), start = hrefs("goal-start"), inc = hrefs("goal-income");
  for (const h of ["https://www.marketplaceph.com/sell/new", "/fulfillment", "/account/business"]) assert.ok(sales.includes(h), `sales ${h}`);
  for (const h of ["/deals", "/group-order", "/benefits", "/pos", "/business-calculators", "/membership/more-benefits", "/get-involved/professional-services"]) assert.ok(exp.includes(h), `expenses ${h}`);
  for (const h of ["https://www.negosyodepot.com/#/explore", "/academy", "/about/mentors"]) assert.ok(start.includes(h), `start ${h}`);
  for (const h of ["https://www.marketplaceph.com/jobs", "/get-involved/affiliate", "/account/rewards", "/get-involved/professional-services"]) assert.ok(inc.includes(h), `income ${h}`);
});

test("a tile opens its list in the menu, one at a time with the sections, and links to all 28 goals", () => {
  assert.match(body, /onClick=\{\(\) => toggle\(g\.key\)\}/);
  assert.match(body, /GOAL_GROUPS\.find\(\(x\) => x\.key === openKey\)/);
  assert.match(body, /filter\(\(l\) => visibleTo\(l, signedIn\)\)\.map\(\(l\) => <li key=\{l\.label\}>\{row\(l\)\}/);
  assert.match(body, /"See all 28 goals", href: "\/start"/);
});
