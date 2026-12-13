// Navigation Phase 11: before-and-after screenshots and a speed comparison of the navigation, on two LOCAL copies of
// flameph.org pointed at the sample-data stand-in (scripts/release/mock-supabase.mjs). Nothing leaves this computer.
//   BEFORE = the site before the navigation work (main at 625248b, 28 Nov 2026)
//   AFTER  = the site now (main after Phases 1 to 10)
// Build and start each copy as in scripts/release/mobile-menu-check.mjs (each on its own port, both with
// NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321), then:
//   BEFORE=http://127.0.0.1:3200 AFTER=http://127.0.0.1:3100 OUT=folder node scripts/release/phase-11-before-after.mjs
// Screenshots: phone (390px) home, menu and Create for a visitor and the sample member; computer (1280px) header.
// Speed: for each copy, page weight (bytes, requests), time to first content and largest content on four pages
// (median of 3 fresh loads), and the network requests sent just by opening the menu. Local timings are only for
// comparing the two copies on the same computer; they are not live-site timings.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const SITES = { before: process.env.BEFORE || "http://127.0.0.1:3200", after: process.env.AFTER || "http://127.0.0.1:3100" };
const OUT = path.resolve(process.env.OUT || "phase-11-out");
const RUNS = Number(process.env.RUNS || 3);
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();

async function open(base, who, width, height = 844) {
  const phone = width < 768;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  await ctx.route(/^https:\/\/(?!127\.0\.0\.1)[^/]+\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "" }));
  if (who === "member") {
    const c = sessionCookie(new URL(base).port);
    await ctx.addCookies([{ name: c.name, value: c.value, url: base }]);
  }
  return { ctx, page: await ctx.newPage() };
}
const go = async (page, url) => { await page.goto(url, { waitUntil: "networkidle" }); await page.waitForTimeout(300); };
const bar = (page) => page.locator("nav[data-shell='bottom-bar']");

async function shots(side, base) {
  const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${side}-${name}.png`) });
  for (const who of ["visitor", "member"]) {
    const { ctx, page } = await open(base, who, 390);
    await go(page, base + (who === "member" ? "/home" : "/"));
    await shot(page, `phone-${who}-home`);
    // Menu: the last tab ("More" before, "Menu" after). Before, the member "More" tab opened a separate page.
    await bar(page).locator("[data-tab]").last().click();
    await page.waitForTimeout(700);
    await page.waitForLoadState("networkidle").catch(() => {});
    await shot(page, `phone-${who}-menu`);
    if (who === "member") {
      await go(page, base + "/home");
      await bar(page).locator("[data-tab]").nth(2).click();
      await page.waitForTimeout(700);
      await page.waitForLoadState("networkidle").catch(() => {});
      await shot(page, "phone-member-create");
    }
    await ctx.close();
    const d = await open(base, who, 1280, 800);
    await go(d.page, base + (who === "member" ? "/home" : "/"));
    await d.page.screenshot({ path: path.join(OUT, `${side}-desktop-${who}-header.png`), clip: { x: 0, y: 0, width: 1280, height: 400 } });
    await d.ctx.close();
  }
}

async function weigh(base, who, p) {
  const { ctx, page } = await open(base, who, 390);
  let bytes = 0, requests = 0;
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; requests += 1; });
  await page.addInitScript(() => { window.__lcp = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true }); });
  await go(page, base + p);
  const t = await page.evaluate(() => ({ fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime || 0, lcp: window.__lcp, dom: document.getElementsByTagName("*").length }));
  // Requests sent only by opening the menu (no tap on any link).
  let menuReq = 0;
  page.on("request", () => { menuReq += 1; });
  const before = menuReq;
  await bar(page).locator("[data-tab]").last().click();
  await page.waitForTimeout(1500);
  const menuRequests = menuReq - before;
  await ctx.close();
  return { bytes, requests, fcp: Math.round(t.fcp), lcp: Math.round(t.lcp), domElements: t.dom, menuRequests };
}
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

const PAGES = [["visitor", "/"], ["visitor", "/news"], ["member", "/home"], ["member", "/news"]];
const speed = [];
for (const [side, base] of Object.entries(SITES)) {
  await shots(side, base);
  for (const [who, p] of PAGES) {
    await weigh(base, who, p); // warm-up (server start-up, first compile of the page)
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await weigh(base, who, p));
    const row = { side, who, page: p };
    for (const k of Object.keys(runs[0])) row[k] = median(runs.map((r) => r[k]));
    speed.push(row);
    console.log(JSON.stringify(row));
  }
}
await writeFile(path.join(OUT, "speed.json"), JSON.stringify(speed, null, 2));
await browser.close();
await mock.close?.();
process.exit(0);
