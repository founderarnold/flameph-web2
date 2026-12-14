// Navigation Phase 8: checks the phone bottom bar and the Create (+) sheet on a LOCAL copy, as a visitor and as the
// sample member (scripts/release/mock-supabase.mjs), at 320, 360, 390 and 430px (and 768px, where the bar is hidden),
// with and without iPhone-style safe areas, and takes screenshots. Build and start the copy as in
// scripts/release/mobile-menu-check.mjs (start it with SSO_SECRET_FLAMEPHPAGES=<any 64 letters, local only>), then:
//   node scripts/release/bottom-bar-check.mjs        (BASE=http://127.0.0.1:3100, OUT=folder)
// Checks: the owner's tabs and order; labels never cut off; tap targets at least 56px tall; the right tab lights up
// (colour, top line and aria-current) on the pages behind it; the end of every page (footer) clears the bar; with safe
// areas the bar grows by the home-indicator inset and stays clear of the side insets; when the keyboard comes up for a
// form field the bar slides away (and is unreachable), a merely focused field keeps it, and it comes back after; the Create sheet and the menu cover the bar; Create has
// the six actions in the owner's order plus Start a Group Order and Group Order / Fulfillment / Flame POS; Escape closes
// it and focus returns to Create; no sideways scrolling. Nothing leaves this computer.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "bottom-bar-out");
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

const results = [];
const record = (who, width, check, pass, note = "") => { results.push({ who, width, check, pass: !!pass, note }); console.log(`${pass ? "ok  " : "FAIL"} ${who} @${width} ${check} ${note}`); };
const browser = await chromium.launch();
const SAFE = { top: 47, bottom: 34, left: 0, right: 0 };
const SAFE_LANDSCAPE = { top: 0, bottom: 21, left: 47, right: 47 };

async function open(who, width, { height = 800, safe = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: width < 768, hasTouch: true });
  await ctx.route(/^https:\/\/(?!127\.0\.0\.1)[^/]+\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>outside</title>" }));
  if (who === "member") {
    const c = sessionCookie(new URL(BASE).port, "sample");
    await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]);
  }
  const page = await ctx.newPage();
  let safeOk = false;
  if (safe) {
    const cdp = await ctx.newCDPSession(page);
    safeOk = await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: safe }).then(() => true).catch(() => false);
  }
  return { ctx, page, safeOk };
}

const go = async (page, p) => { await page.goto(BASE + p, { waitUntil: "networkidle" }); await page.waitForTimeout(150); };
const barRect = (page) => page.locator('nav[data-shell="bottom-bar"]').boundingBox();

async function tabs(page) {
  return page.locator('nav[data-shell="bottom-bar"] [data-tab]').evaluateAll((els) => els.map((e) => {
    const label = e.querySelector("[data-tab-label]");
    const r = e.getBoundingClientRect();
    return {
      key: e.getAttribute("data-tab"), label: label?.textContent, cut: label ? label.scrollWidth > label.clientWidth + 1 || label.getBoundingClientRect().right > r.right + 1 : true,
      h: r.height, w: r.width, current: e.getAttribute("aria-current"), active: e.getAttribute("data-active"),
      color: getComputedStyle(e).color, line: getComputedStyle(e, "::before").content !== "none" && getComputedStyle(e, "::before").height !== "auto",
    };
  }));
}

async function basics(who, width) {
  const { ctx, page } = await open(who, width);
  await go(page, who === "member" ? "/home" : "/");
  const t = await tabs(page);
  const want = who === "member" ? ["Home", "Workspace", "Create", "Inbox", "Menu"] : ["Home", "Explore", "Join Free", "Free Tools", "Menu"];
  record(who, width, "the owner's tabs in order", JSON.stringify(t.map((x) => x.label)) === JSON.stringify(want), t.map((x) => x.label).join(" | "));
  record(who, width, "labels never cut off", t.every((x) => !x.cut));
  record(who, width, "tap targets at least 56px tall and 44px wide", t.every((x) => x.h >= 56 && x.w >= 44), t.map((x) => `${Math.round(x.w)}x${Math.round(x.h)}`).join(" "));
  record(who, width, "no sideways scrolling", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: path.join(OUT, `${who}-${width}-bar.png`) });

  // Firefox report, 14 Dec 2026: something wider than the screen (in the page flow, or a loose absolutely placed box)
  // stretched the area the bar is fixed to, so the bar went below the screen and its tabs past the right edge. Phone
  // emulation behaves the same. With the page clipped (globals.css) the bar must stay on screen, screen-wide.
  const wide = await page.evaluate(async () => {
    const a = Object.assign(document.createElement("div"), { id: "bb-wide-a" }); a.style.cssText = "width:1300px;height:4px";
    const b = Object.assign(document.createElement("div"), { id: "bb-wide-b" }); b.style.cssText = "position:absolute;top:200px;left:0;width:300px;height:4px;transform:translateX(900px)";
    document.querySelector("main").prepend(a); document.querySelector("main").append(b);
    await new Promise((r) => setTimeout(r, 100));
    const bar = document.querySelector('nav[data-shell="bottom-bar"]').getBoundingClientRect();
    const out = { sw: document.documentElement.scrollWidth, w: innerWidth, h: innerHeight, left: bar.left, right: bar.right, bottom: bar.bottom };
    a.remove(); b.remove();
    return out;
  });
  record(who, width, "too-wide content: bar stays on screen and screen-wide, no sideways scrolling",
    wide.sw <= width && wide.w === width && wide.h === 800 && wide.left === 0 && wide.right === width && Math.round(wide.bottom) === 800, JSON.stringify(wide));

  // Active tab on the pages behind each tab.
  const pages = who === "member"
    ? [["/home", "home"], ["/workspace", "workspace"], ["/account/profile", "workspace"], ["/workspace/inbox", "inbox"], ["/messages", "inbox"], ["/new-post", "create"], ["/group-order", null]]
    : [["/", "home"], ["/explore", "explore"], ["/start", "explore"], ["/join", "join"], ["/login", "join"], ["/benefits", "tools"], ["/business-calculators", "tools"], ["/news", null]];
  for (const [p, key] of pages) {
    await go(page, p);
    const s = await tabs(page);
    const lit = s.filter((x) => x.current === "page" || x.active);
    const ok = key === null ? lit.length === 0 : lit.length === 1 && lit[0].key === key && lit[0].line && lit[0].color !== s.find((x) => x.key !== key && x.key !== "menu")?.color;
    record(who, width, `active tab on ${p}: ${key ?? "none"}`, ok, lit.map((x) => x.key).join(","));
  }

  // The end of a long page clears the bar.
  for (const p of who === "member" ? ["/home", "/workspace"] : ["/", "/benefits"]) {
    await go(page, p);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    const bar = await barRect(page);
    const last = await page.evaluate(() => {
      const f = document.querySelector("body > footer");
      const items = f ? [...f.querySelectorAll("a, p, small, span")].filter((e) => e.getClientRects().length) : [];
      return items.length ? Math.max(...items.map((e) => e.getBoundingClientRect().bottom)) : 0;
    });
    record(who, width, `end of ${p} clears the bar`, last > 0 && last <= bar.y, `last text bottom ${Math.round(last)}, bar top ${Math.round(bar.y)}`);
    if (width === 390 && p !== "/") await page.screenshot({ path: path.join(OUT, `${who}-${width}-page-end${p.replace(/\//g, "-")}.png`) });
  }

  // Typing: a field that is only focused keeps the bar; when the keyboard comes up (the visible area shrinks, as on a
  // phone) the bar slides away and can't be reached; it comes back when the keyboard goes.
  const formPage = who === "member" ? "/new-post" : "/join";
  await go(page, formPage);
  const field = page.locator("main textarea, main input[type=email], main input[type=text]").first();
  await field.scrollIntoViewIfNeeded();
  await field.tap();
  await page.waitForTimeout(250);
  const state = () => page.evaluate(() => {
    const n = document.querySelector('nav[data-shell="bottom-bar"]');
    return { inert: n.inert, top: Math.round(n.getBoundingClientRect().top), vh: window.innerHeight, focused: document.activeElement?.tagName };
  });
  const focusedOnly = await state();
  record(who, width, `focused field without keyboard on ${formPage}: bar stays`, !focusedOnly.inert && focusedOnly.top < focusedOnly.vh, JSON.stringify(focusedOnly));
  await page.setViewportSize({ width, height: 450 }); // the keyboard takes the bottom of the screen
  await field.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const typing = await state();
  record(who, width, `keyboard up on ${formPage}: bar slides away and is unreachable`, typing.inert && typing.top >= typing.vh - 1, JSON.stringify(typing));
  const fieldBox = await field.boundingBox();
  record(who, width, "the field being typed in shows above the keyboard", fieldBox && fieldBox.y >= 0 && fieldBox.y < typing.vh);
  if (width === 390) await page.screenshot({ path: path.join(OUT, `${who}-${width}-typing.png`) });
  await page.setViewportSize({ width, height: 800 });
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => { const n = document.querySelector('nav[data-shell="bottom-bar"]'); return { inert: n.inert, bottom: n.getBoundingClientRect().bottom, vh: window.innerHeight }; });
  record(who, width, "bar comes back after typing", !back.inert && Math.abs(back.bottom - back.vh) < 2, JSON.stringify(back));

  // Dialogs cover the bar: Menu for everyone, Create for members.
  await go(page, who === "member" ? "/home" : "/");
  await page.locator('nav[data-shell="bottom-bar"] [data-tab="menu"]').tap();
  await page.locator("#site-menu").waitFor();
  await page.waitForTimeout(300);
  const covered = await page.evaluate(() => { const r = document.querySelector('nav[data-shell="bottom-bar"]').getBoundingClientRect(); const el = document.elementFromPoint(r.left + 10, r.top + r.height / 2); return !el?.closest('nav[data-shell="bottom-bar"]'); });
  record(who, width, "the menu covers the bar", covered);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);

  if (who === "member") {
    const create = page.locator('nav[data-shell="bottom-bar"] [data-tab="create"]');
    await create.tap();
    const sheet = page.locator("#create-sheet");
    await sheet.waitFor();
    await page.waitForTimeout(300);
    const labels = await sheet.locator("[data-create]").evaluateAll((as) => as.map((a) => [a.getAttribute("data-create"), a.getAttribute("href"), a.getBoundingClientRect().height]));
    const order = ["Post a Product", "Create a Business Page", "Post a Community Update", "Request Professional Assistance", "Post a Job", "Create a Business Listing", "Start a Group Order"];
    record(who, width, "Create: the six actions in the owner's order, then Start a Group Order", JSON.stringify(labels.map((l) => l[0])) === JSON.stringify(order), labels.map((l) => l[0]).join(" / "));
    record(who, width, "Create: rows at least 56px tall", labels.every((l) => l[2] >= 56));
    const hrefs = Object.fromEntries(labels.map((l) => [l[0], l[1]]));
    record(who, width, "Create: products and jobs go through the /go screen to MarketplacePH", /^\/go\/marketplaceph/.test(hrefs["Post a Product"]) && /^\/go\/marketplaceph/.test(hrefs["Post a Job"]), `${hrefs["Post a Product"]} ${hrefs["Post a Job"]}`);
    record(who, width, "Create: business page opens the Pages builder signed in", hrefs["Create a Business Page"] === "/sso/authorize?client=flamephpages&return=https%3A%2F%2Fpages.flameph.org%2Fbuild");
    record(who, width, "Create: listing, update, assistance, group order open flameph.org pages",
      hrefs["Create a Business Listing"] === "/account/business" && hrefs["Post a Community Update"] === "/new-post" && hrefs["Request Professional Assistance"] === "/requests/new" && hrefs["Start a Group Order"] === "/group-order/new");
    const quick = await sheet.locator("[data-create-shortcut]").evaluateAll((as) => as.map((a) => [a.textContent, a.getAttribute("href")]));
    record(who, width, "Create: Group Order, Fulfillment and Flame POS one tap away", JSON.stringify(quick) === JSON.stringify([["Group Order", "/group-order"], ["Fulfillment", "/fulfillment"], ["Flame POS", "/pos"]]), JSON.stringify(quick));
    const fits = await sheet.locator("div.relative").first().evaluate((p) => ({ fits: p.getBoundingClientRect().bottom <= window.innerHeight + 1, scrolls: p.scrollHeight > p.clientHeight }));
    record(who, width, "Create: the sheet fits the screen (scrolls inside if needed)", fits.fits, JSON.stringify(fits));
    const coveredC = await page.evaluate(() => { const r = document.querySelector('nav[data-shell="bottom-bar"]').getBoundingClientRect(); const el = document.elementFromPoint(r.left + 10, r.top + r.height / 2); return !el?.closest('nav[data-shell="bottom-bar"]'); });
    record(who, width, "Create covers the bar", coveredC);
    const tab = (await tabs(page)).find((x) => x.key === "create");
    record(who, width, "Create tab lit while the sheet is open", tab.line);
    await page.screenshot({ path: path.join(OUT, `${who}-${width}-create.png`) });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    record(who, width, "Escape closes Create, focus back on Create", !(await sheet.isVisible().catch(() => false)) && (await page.evaluate(() => document.activeElement?.getAttribute("data-tab"))) === "create");
    // Tapping an action closes the sheet, then opens the page.
    await create.tap();
    await sheet.waitFor();
    await sheet.locator('[data-create="Post a Community Update"]').tap();
    await page.waitForURL(/\/new-post/, { timeout: 10000 }).catch(() => {});
    record(who, width, "tapping an action opens its page", new URL(page.url()).pathname === "/new-post");
  }
  await ctx.close();
}

async function safeAreas(who, width) {
  const portrait = await open(who, width, { safe: SAFE });
  if (!portrait.safeOk) { record(who, width, "safe areas (portrait)", false, "this Chromium cannot pretend to have safe areas"); await portrait.ctx.close(); return; }
  await go(portrait.page, who === "member" ? "/home" : "/");
  const bar = await barRect(portrait.page);
  const tabsBox = await portrait.page.locator('nav[data-shell="bottom-bar"] ul').boundingBox();
  const vh = portrait.page.viewportSize().height;
  record(who, width, "safe area: tabs sit above the home indicator", Math.abs(vh - (tabsBox.y + tabsBox.height) - SAFE.bottom) <= 1 && Math.abs(bar.y + bar.height - vh) <= 1, `gap ${Math.round(vh - tabsBox.y - tabsBox.height)}px`);
  await portrait.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await portrait.page.waitForTimeout(200);
  const bar2 = await barRect(portrait.page);
  const last = await portrait.page.evaluate(() => Math.max(...[...document.querySelectorAll("body > footer a, body > footer p, body > footer small")].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().bottom)));
  record(who, width, "safe area: end of page still clears the taller bar", last <= bar2.y, `last ${Math.round(last)}, bar ${Math.round(bar2.y)}`);
  await portrait.page.screenshot({ path: path.join(OUT, `${who}-${width}-safe-area.png`) });
  if (who === "member") {
    await portrait.page.locator('nav[data-shell="bottom-bar"] [data-tab="create"]').tap();
    await portrait.page.locator("#create-sheet").waitFor();
    await portrait.page.waitForTimeout(300);
    const lastRow = await portrait.page.locator("[data-create-shortcut]").last().boundingBox();
    await portrait.page.locator("#create-sheet div.relative").first().evaluate((p) => p.scrollTo(0, p.scrollHeight));
    await portrait.page.waitForTimeout(150);
    const lastRow2 = await portrait.page.locator("[data-create-shortcut]").last().boundingBox();
    record(who, width, "safe area: last Create row clears the home indicator", (lastRow2 ?? lastRow).y + (lastRow2 ?? lastRow).height <= vh - SAFE.bottom);
    await portrait.page.screenshot({ path: path.join(OUT, `${who}-${width}-safe-area-create.png`) });
  }
  await portrait.ctx.close();

  // Landscape phone with a notch on both sides.
  const land = await open(who, 844, { height: 390, safe: SAFE_LANDSCAPE });
  if (land.safeOk) {
    await go(land.page, who === "member" ? "/home" : "/");
    const ul = await land.page.locator('nav[data-shell="bottom-bar"] ul').boundingBox();
    // 844px is wider than 768: the bar is hidden there, as on tablets. Check at 740 wide instead if hidden.
    if (!ul) { record(who, 844, "landscape 844px: bar hidden (header menus instead)", true); }
    await land.ctx.close();
  }
  const land2 = await open(who, 740, { height: 360, safe: SAFE_LANDSCAPE });
  await go(land2.page, who === "member" ? "/home" : "/");
  const ul2 = await land2.page.locator('nav[data-shell="bottom-bar"] ul').boundingBox();
  record(who, 740, "landscape: tabs stay clear of the notch on both sides", ul2 && Math.abs(ul2.x - SAFE_LANDSCAPE.left) <= 1 && Math.abs(740 - (ul2.x + ul2.width) - SAFE_LANDSCAPE.right) <= 1, JSON.stringify(ul2));
  await land2.page.screenshot({ path: path.join(OUT, `${who}-740-landscape-safe-area.png`) });
  await land2.ctx.close();
}

async function tablet(who) {
  const { ctx, page } = await open(who, 768, { height: 1024 });
  await go(page, who === "member" ? "/home" : "/");
  record(who, 768, "no bottom bar from 768px (header menus instead)", !(await page.locator('nav[data-shell="bottom-bar"]').isVisible()));
  const pad = await page.evaluate(() => getComputedStyle(document.querySelector("body > footer")).paddingBottom);
  record(who, 768, "no empty space kept for the bar", pad === "0px", pad);
  await ctx.close();
}

try {
  for (const who of ["visitor", "member"]) {
    for (const w of [320, 360, 390, 430]) await basics(who, w);
    await safeAreas(who, 390);
    await tablet(who);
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
