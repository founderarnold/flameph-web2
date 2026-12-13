// Navigation Phase 1 (owner GO 28 Nov 2026): the phone menu, the new bottom bar, Create, menu search and the platform switcher.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");

/** Loads a src/ TypeScript or JSON module with its "@/..." imports (no Next.js needed). */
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

// Phase 7 (owner 1 Dec 2026): the FLAME PH platform switcher, and account wording that matches how sign-in really works.
const M = await import(await load("src/lib/mobile-menu.ts"));
const E = await import(await load("src/lib/ecosystem.ts"));

test("four platforms in order, with the owner's names, descriptions and approved addresses", async () => {
  assert.deepEqual(M.PLATFORMS.map((p) => [p.name, p.text, p.href]), [
    ["FLAMEPH.org", "Community, membership, business tools and learning.", "/"],
    ["MarketplacePH.com", "Online selling, customers, jobs and hiring.", "https://www.marketplaceph.com/"],
    ["NegosyoDepot.com", "B2B products, suppliers and business packages.", "https://www.negosyodepot.com/"],
    ["ManagersPizza.com", "Pizza business and management opportunities.", "https://www.managerspizza.com"],
  ]);
  for (const p of M.PLATFORMS) {
    await access(new URL(`../public${p.logo}`, import.meta.url));
    assert.match(p.logo, /^\/ecosystem\/icons\/(flameph|marketplaceph|negosyodepot|managerspizza)\.webp$/);
  }
});

test("single sign-on and automatic account creation are told apart, per platform and sign-in state", () => {
  const acc = Object.fromEntries(M.PLATFORMS.map((p) => [p.key, p.account]));
  assert.deepEqual(acc, { flameph: "hub", marketplaceph: "sso-linked", negosyodepot: "sso", managerspizza: "own" });
  const n = M.platformAccountNote;
  assert.match(n("sso", true), /Opens signed in/);
  assert.match(n("sso", false), /No separate account/);
  assert.match(n("sso-linked", true), /Opens signed in\. The first time, a linked MarketplacePH account is made for you\./);
  assert.match(n("sso-linked"), /linked MarketplacePH account is made the first time/);
  for (const s of [true, false, undefined]) {
    assert.equal(n("own", s), "Separate site with its own sign-up and account.");
    assert.doesNotMatch(n("own", s), /FLAME PH account|signed in/i, "Manager's Pizza is never sold as one account");
  }
  assert.doesNotMatch(M.PLATFORMS_INTRO, /Manager.?s Pizza[^.]*(one|same) (account|sign-in)/i);
});

test("signed-in members go through the site's own existing sign-in start page; visitors get the plain page; no tokens", () => {
  assert.equal(E.ecoTarget("marketplaceph", "/jobs"), "https://www.marketplaceph.com/jobs");
  assert.equal(E.ecoTarget("marketplaceph", "/jobs", true), "https://www.marketplaceph.com/auth/flame/start?next=%2Fjobs");
  assert.equal(E.ecoTarget("negosyodepot", "/#/find", true), "https://www.negosyodepot.com/auth/flame/start?mode=login&next=%2F%23%2Ffind");
  assert.equal(E.ecoTarget("negosyodepot", "/", false), "https://www.negosyodepot.com/");
  // Still only listed sites and pages, signed in or not.
  for (const s of [true, false]) {
    assert.equal(E.ecoTarget("managerspizza", "/", s), null);
    assert.equal(E.ecoTarget("marketplaceph", "/admin", s), null);
    assert.equal(E.ecoTarget("marketplaceph", "//evil.example", s), null);
  }
  for (const s of [true, false]) assert.doesNotMatch(E.ecoTarget("marketplaceph", "/", s), /token=|code=|secret/);
});

test("return navigation: /go remembers the flameph.org page, and only same-site paths", () => {
  assert.equal(E.goHref("marketplaceph", "/", undefined, "/m/academy"), "/go/marketplaceph?to=%2F&from=%2Fm%2Facademy");
  assert.equal(E.goHref("marketplaceph"), "/go/marketplaceph?to=%2F", "older links are unchanged");
  assert.equal(E.goHref("negosyodepot", "/", undefined, "/"), "/go/negosyodepot?to=%2F");
  for (const bad of ["//evil.example", "https://evil.example", "/go/marketplaceph?to=/", "\\\\evil", "/a b", "", null, undefined, "x".repeat(201)])
    assert.equal(E.safeFrom(bad), "/", String(bad));
  assert.equal(E.safeFrom("/workspace?tab=1"), "/workspace?tab=1");
});

test("one list everywhere: phone menu, computer header switcher, footer and the /go screen", async () => {
  const list = await read("src/components/PlatformList.tsx");
  assert.match(list, /PLATFORMS\.map/);
  assert.match(list, /platformAccountNote\(p\.account, signedIn\)/);
  assert.match(list, /goHref\(p\.key as "marketplaceph" \| "negosyodepot", "\/", undefined, from\)/);
  assert.match(list, /target="_blank" rel="noopener"/);
  assert.doesNotMatch(list, /token=|\?code=/);
  assert.match(await read("src/components/MobileMenuBody.tsx"), /<PlatformList signedIn=\{signedIn\} from=\{pathname/);
  const sw = await read("src/components/EcosystemSwitcher.tsx");
  assert.match(sw, /<PlatformList signedIn=\{signedIn\} from=\{p/);
  assert.match(sw, /aria-expanded=\{open\}/);
  assert.match(sw, /e\.key === "Escape"/);
  assert.match(await read("src/components/Header.tsx"), /<EcosystemSwitcher signedIn=\{!!member\} \/>/);
  const footer = await read("src/components/EcosystemFooter.tsx");
  assert.match(footer, /<PlatformList columns \/>/);
  assert.doesNotMatch(footer, /One account|works on all three/, "the old three-app claim is gone from flameph.org");
  const go = await read("src/app/go/[app]/page.tsx");
  assert.match(go, /ecoTarget\(app, sp\.to, signedIn\)/);
  assert.match(go, /safeFrom\(sp\.from\)/);
  assert.doesNotMatch(go, /you stay signed in there/);
});
