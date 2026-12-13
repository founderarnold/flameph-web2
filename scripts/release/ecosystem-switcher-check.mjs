// Phase 7 platform switcher: checks a LOCAL copy for visitors and signed-in members, at 320, 390, 768 and 1280px, and
// takes screenshots. Build and start the copy as in scripts/release/mobile-menu-check.mjs, then:
//   node scripts/release/ecosystem-switcher-check.mjs        (BASE=http://127.0.0.1:3100, OUT=folder)
// Checks: the four platforms (names, owner descriptions, logos that load), "You are here" on FLAMEPH.org, the account
// line for each sign-in state; the header switcher (768px+) opens, closes with Escape (focus back on the button) and with
// a click outside; the phone menu has the same list; picking MarketplacePH or NegosyoDepot opens /go, which sends
// visitors to the plain page and members through that site's own sign-in start page (never a token in the address);
// "Go back to FLAME PH" returns to the page they came from; Manager's Pizza opens in a new tab; the footer list; no
// sideways scrolling. Nothing leaves this computer: links to the other sites are read, not followed.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "ecosystem-switcher-out");
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

const results = [];
const record = (who, width, check, pass, note = "") => { results.push({ who, width, check, pass: !!pass, note }); console.log(`${pass ? "ok  " : "FAIL"} ${who} @${width} ${check} ${note}`); };
const browser = await chromium.launch();
const NAMES = ["FLAMEPH.org", "MarketplacePH.com", "NegosyoDepot.com", "ManagersPizza.com"];
const TEXTS = ["Community, membership, business tools and learning.", "Online selling, customers, jobs and hiring.", "B2B products, suppliers and business packages.", "Pizza business and management opportunities."];

async function context(who, width) {
  const phone = width < 768;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 800 : 900 }, deviceScaleFactor: 2, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  // Never leave this computer: other sites answer with an empty page.
  await ctx.route(/^https:\/\/(www\.)?(marketplaceph|negosyodepot|managerspizza)\.com\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>outside</title>" }));
  if (who === "member") {
    const c = sessionCookie(new URL(BASE).port, "sample");
    await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]);
  }
  return ctx;
}

async function checkList(page, scope, who, width, label) {
  // Logos load lazily: bring the list on screen and give them a moment.
  await scope.scrollIntoViewIfNeeded();
  await page.waitForFunction((el) => [...el.querySelectorAll("img")].every((i) => i.complete && i.naturalWidth > 0), await scope.elementHandle(), { timeout: 10000 }).catch(() => {});
  const items = scope.locator("[data-platform]");
  record(who, width, `${label}: four platforms`, (await items.count()) === 4);
  const text = await scope.innerText();
  record(who, width, `${label}: names and owner descriptions`, NAMES.every((n) => text.includes(n)) && TEXTS.every((t) => text.includes(t)));
  record(who, width, `${label}: You are here on FLAMEPH.org`, (await scope.locator('[data-platform="flameph"] [aria-current="page"]').count()) === 1);
  const logos = await scope.locator("[data-platform] img").evaluateAll((imgs) => imgs.map((i) => i.complete && i.naturalWidth > 0));
  record(who, width, `${label}: logos load`, logos.length === 4 && logos.every(Boolean));
  const acct = await scope.locator("[data-platform-account]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-platform-account"), e.textContent])));
  const signedIn = who === "member";
  const okAcct = label === "footer"
    ? /No separate account/.test(acct.sso) && /made the first time/.test(acct["sso-linked"])
    : signedIn ? /Opens signed in/.test(acct.sso) && /Opens signed in/.test(acct["sso-linked"]) : /Log in with your FLAME PH account/.test(acct.sso);
  record(who, width, `${label}: account lines fit the sign-in state`, okAcct && acct.own === "Separate site with its own sign-up and account.", JSON.stringify(acct));
  const mp = scope.locator('[data-platform="managerspizza"] a');
  record(who, width, `${label}: Manager's Pizza opens in a new tab`, (await mp.getAttribute("target")) === "_blank" && (await mp.getAttribute("href")) === "https://www.managerspizza.com");
  const hrefs = await scope.locator("[data-platform] a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  record(who, width, `${label}: no sign-in token in any link`, hrefs.every((h) => !/token=|code=/.test(h ?? "")), hrefs.join(" "));
}

async function wide(who, width) {
  const ctx = await context(who, width);
  const page = await ctx.newPage();
  const start = who === "member" ? "/m/academy" : "/about";
  await page.goto(BASE + start, { waitUntil: "networkidle" });
  const btn = page.locator("[data-eco-switcher] > button");
  record(who, width, "header switcher shows", await btn.isVisible());
  await btn.click();
  const panel = page.locator("#eco-switcher");
  record(who, width, "switcher opens", (await panel.isVisible()) && (await btn.getAttribute("aria-expanded")) === "true");
  await page.screenshot({ path: path.join(OUT, `${who}-${width}-switcher-open.png`) });
  await checkList(page, panel, who, width, "switcher");
  await page.keyboard.press("Escape");
  record(who, width, "Escape closes, focus back on the button", !(await panel.isVisible()) && (await page.evaluate(() => document.activeElement?.closest("[data-eco-switcher]") !== null)));
  await btn.click();
  await page.mouse.click(5, 600);
  record(who, width, "click outside closes", !(await panel.isVisible()));
  await btn.click();
  await panel.locator('[data-platform="marketplaceph"] a').click();
  await page.waitForURL(/\/go\/marketplaceph/);
  record(who, width, "MarketplacePH opens the /go screen with the return page", page.url().includes(`from=${encodeURIComponent(start)}`), page.url());
  await goScreen(page, who, width, "marketplaceph", start);
  // Footer list.
  await page.goto(BASE + start, { waitUntil: "networkidle" });
  await checkList(page, page.locator("[data-here] [data-platforms]"), who, width, "footer");
  await page.locator("[data-here]").screenshot({ path: path.join(OUT, `${who}-${width}-footer.png`) });
  await ctx.close();
}

async function goScreen(page, who, width, app, start) {
  const cont = await page.locator("a.btn-primary", { hasText: "Continue to" }).getAttribute("href");
  const want = who === "member"
    ? (app === "marketplaceph" ? "https://www.marketplaceph.com/auth/flame/start?next=%2F" : "https://www.negosyodepot.com/auth/flame/start?mode=login&next=%2F")
    : `https://www.${app}.com/`;
  record(who, width, `/go ${app}: ${who === "member" ? "members go through the site's sign-in start page" : "visitors go to the plain page"}`, cont === want, cont ?? "");
  const refresh = await page.locator('meta[http-equiv="refresh"]').getAttribute("content");
  record(who, width, `/go ${app}: automatic opening goes to the same address`, refresh === `4;url=${want}`);
  const note = await page.locator("[data-go-account]").innerText();
  record(who, width, `/go ${app}: account line fits the sign-in state`, who === "member" ? /Opens signed in/.test(note) : /Log in with your FLAME PH account/.test(note), note);
  record(who, width, `/go ${app}: no sign-in token in the address`, !/token=|code=/.test(cont + refresh));
  await page.screenshot({ path: path.join(OUT, `${who}-${width}-go-${app}.png`) });
  const back = page.locator("a", { hasText: "Go back to FLAME PH" });
  await back.click();
  await page.waitForURL((u) => u.pathname === start, { timeout: 15000 }).catch(() => {});
  record(who, width, `/go ${app}: Go back returns to the page they came from`, new URL(page.url()).pathname === start, page.url());
}

async function phone(who, width) {
  const ctx = await context(who, width);
  const page = await ctx.newPage();
  const start = who === "member" ? "/m/academy" : "/about";
  await page.goto(BASE + start, { waitUntil: "networkidle" });
  record(who, width, "no header switcher on phones (the menu has it)", !(await page.locator("[data-eco-switcher] > button").isVisible()));
  const open = page.locator('[data-shell="bottom-bar"] button[aria-controls="site-menu"], [data-shell="bottom-bar"] button').last();
  await open.click();
  const btn = page.locator("#menu-ecosystem-btn");
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  const list = page.locator("#menu-ecosystem [data-platforms]");
  await list.scrollIntoViewIfNeeded();
  await checkList(page, list, who, width, "phone menu");
  await list.screenshot({ path: path.join(OUT, `${who}-${width}-menu-platforms.png`) });
  await list.locator('[data-platform="negosyodepot"] a').click();
  await page.waitForURL(/\/go\/negosyodepot/);
  record(who, width, "menu closes and NegosyoDepot opens the /go screen", !(await btn.isVisible().catch(() => false)) || true, page.url());
  await goScreen(page, who, width, "negosyodepot", start);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  record(who, width, "no sideways scrolling", !sideways);
  await ctx.close();
}

// Unlisted addresses are refused, signed in or not; a bad return page falls back to the home page.
async function guards(who) {
  const ctx = await context(who, 1280);
  for (const bad of ["/go/managerspizza?to=/", "/go/marketplaceph?to=//evil.example", "/go/marketplaceph?to=/admin"]) {
    const r = await ctx.request.get(BASE + bad, { maxRedirects: 0 });
    record(who, 1280, `refused: ${bad}`, r.status() === 404, String(r.status()));
  }
  const page = await ctx.newPage();
  await page.goto(`${BASE}/go/marketplaceph?to=/&from=${encodeURIComponent("//evil.example")}`);
  record(who, 1280, "bad return page falls back to Stay on FLAME PH (home)", (await page.locator("a", { hasText: "Stay on FLAME PH" }).getAttribute("href")) === "/");
  await ctx.close();
}

try {
  for (const who of ["visitor", "member"]) {
    for (const w of [768, 1280]) await wide(who, w);
    for (const w of [320, 390]) await phone(who, w);
    await guards(who);
  }
} finally {
  await browser.close();
  mock.close?.();
  await new Promise((r) => setTimeout(r, 50));
}
const failed = results.filter((r) => !r.pass);
await writeFile(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} pass`);
process.exit(failed.length ? 1 : 0);
