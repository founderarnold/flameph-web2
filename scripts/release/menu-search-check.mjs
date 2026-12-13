// Mobile menu Phase 6 (menu search): checks a LOCAL copy in a real phone-sized browser, as a visitor, an ordinary member
// and sample members with approved roles (scripts/release/mock-supabase.mjs PERSONAS).
//  1. The twelve owner keywords each show the right pages, with the category they sit under.
//  2. Case and extra spaces do not change the results; the clear button and Escape work; no-results message shows.
//  3. Permission filtering: visitors never see member pages or dashboards; members see only their own dashboards.
//  4. Speed and no database calls: typing makes no network request at all; results appear within a frame or two.
//  5. Accessibility: the box has a label, results count is read aloud, every row is at least 48px tall, keyboard works.
// Build and start the copy as in scripts/release/my-workspaces-check.mjs:
//   SUPABASE_SERVICE_ROLE_KEY=sample SSO_SECRET_FLAMEPHPAGES=<64 random letters> npx next start -p 3100
//   node scripts/release/menu-search-check.mjs        (BASE=http://127.0.0.1:3100, OUT=folder)

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "menu-search-out");
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

const results = [];
const record = (area, who, check, pass, note = "") => { results.push({ area, who, check, pass: !!pass, note }); console.log(`${pass ? "ok  " : "FAIL"} [${area}] ${who} ${check} ${note}`); };
const browser = await chromium.launch();

async function openMenu(who, width = 390) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  if (who !== "visitor") {
    const c = sessionCookie(new URL(BASE).port, who === "member" ? "sample" : who);
    await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]);
  }
  const page = await ctx.newPage();
  await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
  await page.locator("[data-shell='bottom-bar'] button[aria-controls='site-menu']").click();
  await page.locator("#site-menu #menu-search").waitFor();
  return { ctx, page };
}
const box = (page) => page.locator("#site-menu #menu-search");
const hrefs = (page) => page.locator("#site-menu [data-result]").evaluateAll((els) => els.map((e) => e.getAttribute("data-result")));
async function type(page, q) {
  await box(page).fill("");
  await box(page).pressSequentially(q, { delay: 15 });
  // Wait until the list shows the results for the whole word (it may lag a moment behind very fast typing).
  await page.waitForFunction((q) => { const p = document.querySelector("#site-menu [data-result-count]"); return !p || p.dataset.query === q.trim().toLowerCase().replace(/\s+/g, " "); }, q, { timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(50);
}

// ---- 1-2. Keywords, normalizing, clear, no results (visitor) ----
const KEYWORDS = {
  Puhunan: "/opportunities", Negosyo: "/go/negosyodepot", Trabaho: "/go/marketplaceph", Kita: "/get-involved/affiliate", Benta: "/pos",
  Tipid: "/deals", Libre: "/benefits", Supplier: "/go/negosyodepot", Delivery: "/fulfillment", POS: "/pos", Training: "/academy", Referral: "/get-involved/affiliate",
};
{
  const { ctx, page } = await openMenu("visitor");
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  for (const [q, want] of Object.entries(KEYWORDS)) {
    await type(page, q);
    const got = await hrefs(page);
    // External pages are opened through /go/<site>; compare the start of the address.
    const links = await page.locator("#site-menu [data-result] a").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    record("keywords", "visitor", `"${q}" finds ${want}`, got.some((h) => h.startsWith(want)) || links.some((h) => h?.startsWith(want)), `${got.length} results`);
    const subs = await page.locator("#site-menu [data-result] [data-row-sub]").allInnerTexts();
    record("keywords", "visitor", `"${q}" results name their category`, subs.length === got.length && subs.every((t) => t.trim().length > 0));
    if (["Puhunan", "Tipid", "POS"].includes(q)) await page.screenshot({ path: path.join(OUT, `phone-390-visitor-search-${q.toLowerCase()}.png`) });
  }
  record("speed", "visitor", "typing made no network request (no database, no search service)", requests.length === 0, requests.slice(0, 3).join(" "));

  await type(page, "tipid");
  const plain = await hrefs(page);
  await type(page, "   TiPiD    ");
  record("normalize", "visitor", "case and extra spaces give the same results", JSON.stringify(await hrefs(page)) === JSON.stringify(plain));
  await type(page, "group     ORDER");
  record("normalize", "visitor", "spaces between words are squeezed", (await hrefs(page)).includes("/deals"));

  // Clear button
  const clear = page.locator("#site-menu [data-clear-search]");
  record("clear", "visitor", "clear button shows while there are words", await clear.isVisible());
  const cb = await clear.boundingBox();
  record("accessibility", "visitor", "clear button is at least 44x44px", cb && cb.width >= 44 && cb.height >= 44, cb ? `${cb.width}x${cb.height}` : "");
  await clear.click();
  record("clear", "visitor", "clearing empties the box and shows the full menu again", (await box(page).inputValue()) === "" && await page.locator("#site-menu [data-menu-goals]").isVisible());
  record("clear", "visitor", "focus goes back to the search box", await box(page).evaluate((e) => document.activeElement === e));

  // Escape: first clears, then closes
  await type(page, "pos");
  await page.keyboard.press("Escape");
  record("keyboard", "visitor", "Escape clears the words and keeps the menu open", (await box(page).inputValue()) === "" && await page.locator("#site-menu").isVisible());
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  record("keyboard", "visitor", "a second Escape closes the menu", (await page.locator("#site-menu").count()) === 0);
  await page.locator("[data-shell='bottom-bar'] button[aria-controls='site-menu']").click();
  await box(page).waitFor();

  // No results
  await type(page, "zzqxv");
  const none = page.locator("#site-menu [data-no-results]");
  record("no results", "visitor", "helpful no-results message", await none.isVisible() && /Walang nahanap/.test(await none.innerText()) && /puhunan/.test(await none.innerText()));
  record("no results", "visitor", "status line says no matches", /No matches/.test(await page.locator("#site-menu [data-result-count]").innerText()));
  await page.screenshot({ path: path.join(OUT, "phone-390-visitor-no-results.png") });
  await none.getByRole("button", { name: /Clear search/ }).click();
  record("no results", "visitor", "the message's own clear button works", (await box(page).inputValue()) === "");

  // Accessibility basics
  const label = await page.locator("#site-menu label[for='menu-search']").count();
  record("accessibility", "visitor", "search box has a label", label === 1);
  await type(page, "libre");
  record("accessibility", "visitor", "result count is in a status region (read aloud)", /match/.test(await page.locator("#site-menu [role='status'][data-result-count]").innerText()));
  const small = await page.locator("#site-menu [data-result] a").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 48).length);
  record("accessibility", "visitor", "every result row is at least 48px tall", small === 0, `${small} short rows`);
  // Keyboard: Down arrow from a result moves to the next one
  await page.locator("#site-menu [data-result] a").first().focus();
  await page.keyboard.press("ArrowDown");
  const second = await page.locator("#site-menu [data-result] a").nth(1).evaluate((e) => document.activeElement === e);
  record("keyboard", "visitor", "arrow keys move between results", second);
  // Opening a result goes to the page
  await page.locator("#site-menu [data-result='/benefits'] a").click();
  await page.waitForURL(/\/benefits$/);
  record("navigate", "visitor", "tapping a result opens the page and closes the menu", (await page.locator("#site-menu").count()) === 0);

  // 320px phone: no sideways scroll
  await ctx.close();
  const narrow = await openMenu("visitor", 320);
  await type(narrow.page, "puhunan");
  const overflow = await narrow.page.locator("#site-menu nav").evaluate((n) => n.scrollWidth > n.clientWidth + 1);
  record("layout", "visitor", "no sideways scroll at 320px", !overflow);
  await narrow.page.screenshot({ path: path.join(OUT, "phone-320-visitor-search-puhunan.png") });
  await narrow.ctx.close();
}

// ---- 3. Permission filtering ----
const MEMBER_ONLY = ["/account/rewards", "/messages", "/workspace", "/account/profile", "/new-post", "/requests", "/group-order"];
const DASHBOARDS = ["/admin", "/admin/moderation", "/admin/partners", "/admin/partners/commissions", "/partner-us/offers", "/partner-us/samples", "/partner-us/signature", "/partner-us/commissions", "/partner-us/territories", "/partner-us/contracts"];
const PROBES = ["referral", "messages", "dashboard", "profile", "post", "admin", "administration", "moderation", "partner", "commissions", "samples", "signature", "territories", "contracts", "tipid"];
const EXPECT = {
  visitor: [],
  member: [],
  admin: ["/admin", "/admin/moderation", "/admin/partners"],
  finance: ["/admin/partners/commissions"],
  supplier: ["/partner-us/offers", "/partner-us/commissions", "/partner-us/contracts", "/partner-us/territories"],
  tester: ["/partner-us/samples"],
};
for (const who of Object.keys(EXPECT)) {
  const { ctx, page } = await openMenu(who);
  const seen = new Set();
  for (const q of PROBES) { await type(page, q); for (const h of await hrefs(page)) seen.add(h); }
  const dash = DASHBOARDS.filter((h) => seen.has(h));
  record("permissions", who, "dashboards found are exactly the ones their approved roles open", JSON.stringify(dash.sort()) === JSON.stringify([...EXPECT[who]].sort()), dash.join(" ") || "none");
  const member = MEMBER_ONLY.filter((h) => seen.has(h));
  record("permissions", who, who === "visitor" ? "no member-only pages" : "member pages found", who === "visitor" ? member.length === 0 : member.length >= 4, member.join(" ") || "none");
  if (who === "visitor") record("permissions", who, "visitors get the public Group Order page", seen.has("/deals") && !seen.has("/group-order"));
  if (who === "member") record("permissions", who, "members get their own Group Order page", seen.has("/group-order") && !seen.has("/deals"));
  if (EXPECT[who].length) {
    await type(page, who === "admin" ? "administration" : who === "finance" ? "commissions" : who === "tester" ? "samples" : "best offers");
    const first = await page.locator("#site-menu [data-result]").first().innerText();
    record("permissions", who, "a dashboard result says My Workspaces", /My Workspaces/.test(first), first.replace(/\n/g, " / "));
    await page.screenshot({ path: path.join(OUT, `phone-390-${who}-search-dashboard.png`) });
  } else if (who === "member") {
    await type(page, "referral");
    await page.screenshot({ path: path.join(OUT, "phone-390-member-search-referral.png") });
  }
  await ctx.close();
}

// ---- 4. Speed: time from a key press to the results on screen ----
{
  const { ctx, page } = await openMenu("supplier");
  const times = [];
  for (const q of ["puhunan", "training", "supplier", "delivery", "kita"]) {
    await box(page).fill("");
    const ms = await page.evaluate(async (q) => {
      const input = document.querySelector("#site-menu #menu-search");
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      const t0 = performance.now();
      setter.call(input, q);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) => { const tick = () => (document.querySelector("#site-menu [data-result]") ? r() : requestAnimationFrame(tick)); tick(); });
      return performance.now() - t0;
    }, q);
    times.push(ms);
  }
  const worst = Math.max(...times);
  record("speed", "supplier", "results show within 100 ms of typing", worst < 100, `${times.map((t) => t.toFixed(0)).join(", ")} ms`);
  await ctx.close();
}

await browser.close();
await mock.close?.();
const failed = results.filter((r) => !r.pass);
await writeFile(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} checks pass`);
process.exit(failed.length ? 1 : 0);
