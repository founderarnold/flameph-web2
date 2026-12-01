// Role dashboards (1 Dec 2026): checks a LOCAL copy, signed in as sample members who signed up as fulfillment hub
// operator, volunteer professional, resource speaker or affiliate (scripts/release/mock-supabase.mjs SIGNUP_PERSONAS),
// plus a visitor, an ordinary member and a business owner.
//  1. Menus: the phone menu (390px) and the computer Account menu (1280px) show the right My Workspaces rows, and
//     My Business Pages appears once (My Workspaces for business owners, My FLAME Workspace for everyone else).
//  2. Each dashboard opens for members (with their own sign-up, or the "sign up first" state), sends visitors to Log in,
//     fits 320 / 768 / 1280 px without sideways scrolling, has one h1, labelled sections and 44px tap targets.
// Build and start the copy as in scripts/release/my-workspaces-check.mjs:
//   SUPABASE_SERVICE_ROLE_KEY=sample SSO_SECRET_FLAMEPHPAGES=<64 random letters> npx next start -p 3100
//   node scripts/release/role-dashboards-check.mjs        (BASE=http://127.0.0.1:3100, OUT=folder)

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "role-dashboards-out");
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

const DASH = { hub: "/workspace/fulfillment-hub", volunteer: "/workspace/volunteer", speaker: "/workspace/speaker", affiliate: "/workspace/affiliate" };
/** My Workspaces rows each person should see. */
const MENU = { member: [], brand: ["/account/business"], hub: [DASH.hub], volunteer: [DASH.volunteer],
  // The sample speaker also joined the speaker and mentor waitlist as "Both", so the volunteer dashboard shows too.
  speaker: [DASH.volunteer, DASH.speaker], affiliate: [DASH.affiliate],
  brand_hub: ["/account/business", DASH.hub] };
const PEOPLE = Object.keys(MENU);

const results = [];
const record = (area, who, check, pass, note = "") => { results.push({ area, who, check, pass: !!pass, note }); console.log(`${pass ? "ok  " : "FAIL"} [${area}] ${who} ${check} ${note}`); };
const browser = await chromium.launch();
async function context(who, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.DPR || 1), ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  if (who !== "visitor") {
    const c = sessionCookie(new URL(BASE).port, who === "member" ? "sample" : who);
    await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]);
  }
  return ctx;
}

// ---- 1. Menus ----
for (const who of PEOPLE) {
  const want = MENU[who];
  const ctx = await context(who, { width: 390, height: 800 }, true);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
  await page.locator("[data-shell='bottom-bar'] button[aria-controls='site-menu']").click();
  await page.locator("#site-menu [data-menu-account]").waitFor();
  const dash = page.locator("#site-menu [data-menu-section='dashboards']");
  record("phone menu", who, "My Workspaces shown only when there is one", want.length ? (await dash.count()) === 1 : (await dash.count()) === 0);
  if (want.length) {
    await dash.click();
    await page.waitForTimeout(250);
    const rows = await page.locator("#site-menu [data-workspace]").evaluateAll((els) => els.map((e) => ({ h: e.getAttribute("data-workspace"), t: e.innerText })));
    record("phone menu", who, "exactly the right workspaces", JSON.stringify(rows.map((r) => r.h)) === JSON.stringify(want), rows.map((r) => r.h).join(" "));
    record("phone menu", who, "each row says why it is there", rows.every((r) => /sign-up|Owner/.test(r.t)));
    await dash.evaluate((e) => e.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `phone-390-${who}-my-workspaces.png`) });
    await dash.click();
  }
  const ws = page.locator("#site-menu [data-menu-section='workspace']");
  await ws.click();
  await page.waitForTimeout(250);
  const wsLinks = await page.locator("#site-menu a").evaluateAll((els) => els.filter((e) => e.closest("li") && !e.closest("[data-workspace]")).map((e) => e.getAttribute("href")));
  const owner = want.includes("/account/business");
  const inWs = wsLinks.filter((h) => h === "/account/business").length;
  // The Shortcuts row "My Businesses" also opens /account/business (Phase 4) and stays for everyone.
  const shortcut = await page.locator("#site-menu [data-menu-shortcuts] a[href='/account/business'], #site-menu a[href='/account/business']").count();
  record("phone menu", who, owner ? "My Business Pages not repeated in My FLAME Workspace" : "My FLAME Workspace keeps My Businesses & Business Pages",
    owner ? !(await page.locator("#site-menu a", { hasText: "My Businesses & Business Pages" }).count()) : (await page.locator("#site-menu a", { hasText: "My Businesses & Business Pages" }).count()) === 1,
    `links to /account/business in menu: ${shortcut}, ${inWs}`);
  await ws.evaluate((e) => e.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, `phone-390-${who}-my-flame-workspace.png`) });
  await ctx.close();

  const dctx = await context(who, { width: 1280, height: 900 }, false);
  const dp = await dctx.newPage();
  await dp.goto(`${BASE}/about`, { waitUntil: "networkidle" });
  await dp.locator("button[aria-controls='menu-account']").first().click();
  await dp.waitForTimeout(250);
  const drows = await dp.locator("#menu-account [data-workspace]").evaluateAll((els) => els.map((e) => e.getAttribute("data-workspace")));
  record("computer Account menu", who, "exactly the right workspaces", JSON.stringify(drows) === JSON.stringify(want), drows.join(" "));
  if (want.length) await dp.screenshot({ path: path.join(OUT, `desktop-1280-${who}-account-menu.png`) });
  await dctx.close();
}

// ---- 2. The dashboards ----
const SIZES = [["phone", 320, 720, true], ["tablet", 768, 1000, true], ["desktop", 1280, 900, false]];
for (const [key, href] of Object.entries(DASH)) {
  // Visitor: sent to Log in, then back here.
  const vctx = await context("visitor", { width: 390, height: 800 }, true);
  const r = await vctx.request.get(`${BASE}${href}`, { maxRedirects: 0 });
  record("dashboard", "visitor", `${href} sends visitors to Log in`, r.status() >= 300 && r.status() < 400 && (r.headers().location ?? "").includes(`/login?next=${encodeURIComponent(href)}`), r.headers().location ?? String(r.status()));
  await vctx.close();
  for (const who of [key, "member"]) {
    for (const [size, w, h, mobile] of SIZES) {
      const ctx = await context(who, { width: w, height: h }, mobile);
      const page = await ctx.newPage();
      const res = await page.goto(`${BASE}${href}`, { waitUntil: "networkidle" });
      const tag = `${href} @${w}px`;
      record("dashboard", who, `${tag} opens`, res.status() === 200);
      const n = Number(await page.locator("[data-signups]").getAttribute("data-signups"));
      record("dashboard", who, `${tag} shows ${who === "member" ? "no sign-up and where to sign up" : "their own sign-ups"}`, who === "member" ? n === 0 && (await page.getByText("We have no sign-up from this account yet").count()) === 1 : n > 0);
      if (who !== "member") record("dashboard", who, `${tag} status in plain words`, (await page.locator("[data-signup-status]").count()) === n);
      if (key === "speaker" && who === "speaker") {
        record("dashboard", who, `${tag} shows Approved`, (await page.locator('[data-signup-status="approved"]').count()) === 1);
        record("dashboard", who, `${tag} shows Not approved`, (await page.locator('[data-signup-status="not_approved"]').count()) === 1);
        record("dashboard", who, `${tag} no "Reviewed by our team"`, (await page.getByText("Reviewed by our team").count()) === 0);
      }
      record("dashboard", who, `${tag} one page title`, (await page.locator("main h1, h1").count()) === 1);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      record("dashboard", who, `${tag} no sideways scrolling`, overflow <= 0, `overflow ${overflow}px`);
      const small = await page.locator("main a, main button").evaluateAll((els) => els.filter((e) => e.offsetParent && !e.closest("p,dd")).map((e) => [e.textContent.trim().slice(0, 30), Math.round(e.getBoundingClientRect().height)]).filter(([, hh]) => hh < 44));
      record("dashboard", who, `${tag} tap targets 44px+`, small.length === 0, JSON.stringify(small.slice(0, 3)));
      const unlabeled = await page.locator("main section").evaluateAll((els) => els.filter((e) => !e.getAttribute("aria-labelledby") && !e.getAttribute("aria-label")).length);
      record("dashboard", who, `${tag} every section has a heading label`, unlabeled === 0);
      await page.screenshot({ path: path.join(OUT, `${size}-${w}-${key}-${who === "member" ? "no-signup" : "signed-up"}.png`), fullPage: true });
      await ctx.close();
    }
  }
}

// 3. Admin > Form inbox (0044): role sign-ups show their decision and a Decision choice; other forms do not.
for (const [size, w, h, mobile] of SIZES) {
  const ctx = await context("admin", { width: w, height: h }, mobile);
  const page = await ctx.newPage();
  const res = await page.goto(`${BASE}/admin/submissions`, { waitUntil: "networkidle" });
  const tag = `/admin/submissions @${w}px`;
  record("inbox", "admin", `${tag} opens`, res.status() === 200);
  record("inbox", "admin", `${tag} role sign-ups carry a decision`, (await page.locator("details[data-approval]").count()) === 6);
  record("inbox", "admin", `${tag} other forms carry none`, (await page.locator("details[data-submission]:not([data-approval])").count()) === 1);
  await page.locator('details[data-approval="not_approved"]').first().evaluate((d) => (d.open = true));
  record("inbox", "admin", `${tag} Decision choice inside`, (await page.locator('details[open] select[name="approval"]').count()) === 1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  record("inbox", "admin", `${tag} no sideways scrolling`, overflow <= 0, `overflow ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${size}-${w}-admin-form-inbox.png`), fullPage: true });
  await ctx.close();
}

await browser.close();
mock.close();
const failed = results.filter((r) => !r.pass);
await writeFile(path.join(OUT, "results.json"), JSON.stringify({ base: BASE, when: new Date().toISOString(), results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
