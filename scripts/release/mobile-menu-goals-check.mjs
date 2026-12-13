// Mobile menu Phase 3: checks the "Ano ang gusto mong gawin?" goal tiles on a LOCAL copy, as a visitor and as the sample
// member (scripts/release/mock-supabase.mjs), at 320, 360, 390, 412 and 430px, and takes screenshots.
// Build and start the copy as in scripts/release/mobile-menu-check.mjs, then: node scripts/release/mobile-menu-goals-check.mjs
// Checks: heading; four tiles, two per row, same size, at least 48px tall, no sideways scrolling; tiles above the menu
// sections; a tap opens that goal's list (one open at a time, aria-expanded); every row opens a working page
// (internal and /go/ addresses answer below 400); tapping a row closes the menu and opens the page; nothing on 768px+.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "mobile-menu-goals-out");
const WIDTHS = (process.env.WIDTHS || "320,360,390,412,430").split(",").map(Number);
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

const results = [];
const links = {};
const record = (who, width, check, pass, note = "") => { results.push({ who, width, check, pass, note }); console.log(`${pass ? "ok  " : "FAIL"} ${who} @${width} ${check} ${note}`); };
const browser = await chromium.launch();

async function context(who, viewport, mobile = true) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  if (who === "member") {
    const c = sessionCookie(new URL(BASE).port);
    await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]);
  }
  return ctx;
}
const statusCache = new Map();
async function status(ctx, href) {
  const key = href;
  if (!statusCache.has(key)) {
    const r = await ctx.request.get(new URL(href, BASE).toString(), { maxRedirects: 0 }).catch((e) => ({ status: () => 0, err: e }));
    statusCache.set(key, r.status());
  }
  return statusCache.get(key);
}

for (const who of ["visitor", "member"]) {
  for (const width of WIDTHS) {
    const ctx = await context(who, { width, height: 720 });
    const page = await ctx.newPage();
    const errors = []; page.on("pageerror", (e) => errors.push(String(e.message)));
    await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
    await page.locator("[data-shell='bottom-bar'] button[aria-controls='site-menu']").click();
    const goals = page.locator("#site-menu [data-menu-goals]");
    await goals.waitFor(); await page.waitForTimeout(350);
    const tag = `phone-${width}-${who}`;
    await page.screenshot({ path: path.join(OUT, `${tag}-0-menu-open.png`) });
    record(who, width, "heading", (await goals.locator("h2").innerText()).trim() === "Ano ang gusto mong gawin?");
    const tiles = goals.locator("[data-goal-tile]");
    const boxes = await tiles.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, label: e.textContent.trim() }; }));
    record(who, width, "four tiles in owner order", boxes.map((b) => b.label).join("|") === "Increase Sales|Reduce Expenses|Start a Business|Earn Extra Income");
    record(who, width, "two per row", boxes[0].y === boxes[1].y && boxes[2].y === boxes[3].y && boxes[2].y > boxes[0].y && boxes[0].x === boxes[2].x);
    record(who, width, "same size, 48px+", boxes.every((b) => b.h >= 48 && Math.abs(b.w - boxes[0].w) < 1 && Math.abs(b.h - boxes[0].h) < 1), `${Math.round(boxes[0].w)}x${Math.round(boxes[0].h)}`);
    const sectionTop = await page.locator("#site-menu [data-menu-home]").evaluate((e) => e.getBoundingClientRect().y);
    record(who, width, "tiles above the sections", boxes[3].y < sectionTop);
    record(who, width, "tiles in first screen", boxes[3].y + boxes[3].h <= 720, `bottom ${Math.round(boxes[3].y + boxes[3].h)}px`);
    const sideways = () => page.locator("#site-menu nav").evaluate((n) => n.scrollWidth > n.clientWidth + 1);
    record(who, width, "no sideways scroll", !(await sideways()));
    for (let i = 0; i < 4; i++) {
      const t = tiles.nth(i);
      await t.click(); await page.waitForTimeout(150);
      const key = await t.getAttribute("data-goal-tile");
      const expanded = await tiles.evaluateAll((els) => els.map((e) => e.getAttribute("aria-expanded")));
      const list = goals.locator(`[data-goal-list='${key}']`);
      record(who, width, `${key} opens, others closed`, expanded.filter((x) => x === "true").length === 1 && expanded[i] === "true" && await list.isVisible());
      record(who, width, `${key} rows 48px+, no sideways scroll`, (await list.locator("a").evaluateAll((as) => as.every((a) => a.getBoundingClientRect().height >= 48))) && !(await sideways()));
      if (width === 320 || width === 390) { await list.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, `${tag}-${i + 1}-${key}.png`) }); }
      const rows = await list.locator("a").evaluateAll((as) => as.map((a) => ({ label: a.querySelector("span span")?.textContent.trim() ?? a.textContent.trim(), href: a.getAttribute("href"), newTab: a.target === "_blank" })));
      if (width === 390) links[`${who} ${key}`] = rows;
      if (width === 390) for (const r of rows) {
        if (/^https?:/.test(r.href)) { record(who, width, `row ${r.label}`, r.newTab && r.href.startsWith("https://"), `${r.href} (other site, new tab)`); continue; }
        const s = await status(ctx, r.href);
        record(who, width, `row ${r.label}`, s > 0 && s < 400, `${r.href} -> ${s}`);
        r.status = s;
      }
    }
    // Opening a section closes the goal list (one open at a time).
    await page.locator("#site-menu [data-menu-section='benefits']").click(); await page.waitForTimeout(150);
    record(who, width, "section closes goal list", (await goals.locator("[data-goal-list]").count()) === 0);
    await tiles.nth(1).click(); await page.waitForTimeout(150);
    record(who, width, "goal closes section", (await page.locator("#site-menu [data-menu-section='benefits']").getAttribute("aria-expanded")) === "false");
    // Tap a row: the menu closes and the page opens.
    await goals.locator("[data-goal-list] a[href='/benefits']").click();
    await page.waitForURL(/\/benefits$/, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(400);
    record(who, width, "tap opens page, menu closes", page.url().endsWith("/benefits") && !(await page.locator("#site-menu [data-menu-goals]").isVisible().catch(() => false)));
    record(who, width, "no page errors", errors.length === 0, errors.join("; "));
    await ctx.close();
  }
  const ctx = await context(who, { width: 1280, height: 800 }, false);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
  record(who, 1280, "computer: no goal tiles shown", (await page.locator("[data-menu-goals]").count()) === 0);
  await page.screenshot({ path: path.join(OUT, `desktop-1280-${who}-header.png`) });
  await ctx.close();
}

await browser.close(); await mock.close?.();
await writeFile(path.join(OUT, "results.json"), JSON.stringify({ results, links }, null, 2));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} pass`);
process.exit(failed.length ? 1 : 0);
