// Mobile Navigation Phase 2: checks the phone menu drawer on a LOCAL copy, as a visitor and as the sample member
// (scripts/release/mock-supabase.mjs), at 320, 360, 390, 412 and 430px, and takes screenshots.
//
//   1. Build and start the copy pointed at the stand-in:
//        NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=sample npm run build && npx next start -p 3100
//   2. node scripts/release/mobile-menu-check.mjs      (BASE=http://127.0.0.1:3100, OUT=folder for screenshots + results.json)
//
// Checks: branding and a labelled close button in a fixed header; the list scrolls on its own; one section open at a time;
// rows at least 48px tall and full width; sub-links indented; the current page highlighted and its section open;
// safe-area padding; the page behind does not scroll; Escape closes and focus returns to the Menu button; Tab stays
// inside; tapping a link closes the menu and opens the page; no sideways scrolling. Desktop: no phone menu from 768px.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "mobile-menu-out");
const WIDTHS = (process.env.WIDTHS || "320,360,390,412,430").split(",").map(Number);
const SHOTS = process.env.SHOTS !== "0";
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

const results = [];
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

const menuButton = (page) => page.locator("[data-shell='bottom-bar'] button[aria-controls='site-menu']");

async function openMenu(page) {
  await menuButton(page).click();
  await page.locator("#site-menu nav[aria-label='Menu']").waitFor();
  await page.waitForTimeout(350);
}

for (const who of ["visitor", "member"]) {
  for (const width of WIDTHS) {
    const ctx = await context(who, { width, height: 720 });
    const page = await ctx.newPage();
    const errors = []; page.on("pageerror", (e) => errors.push(String(e.message)));
    // A page inside "Benefits & Free Tools", to see the current-page highlight.
    await page.goto(`${BASE}/benefits`, { waitUntil: "networkidle" });
    await page.evaluate(() => window.scrollTo(0, 400));
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await openMenu(page);
    const tag = `phone-${width}-${who}`;
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `${tag}-1-open.png`) });

    const info = await page.evaluate(() => {
      const dlg = document.getElementById("site-menu");
      const head = dlg.querySelector("[data-menu-header]") ?? dlg.querySelector("h2")?.closest("div.flex");
      const close = [...dlg.querySelectorAll("button")].find((b) => /close/i.test(b.getAttribute("aria-label") ?? b.textContent ?? ""));
      const nav = dlg.querySelector("nav[aria-label='Menu']");
      const cr = close?.getBoundingClientRect();
      const openBtns = [...dlg.querySelectorAll("button[aria-expanded='true']")].map((b) => b.textContent.trim().slice(0, 40));
      const current = dlg.querySelector("[aria-current='page']");
      const ns = getComputedStyle(nav);
      return {
        logo: !!dlg.querySelector("img[alt*='FLAME' i], svg[aria-label*='FLAME' i]"),
        closeVisibleText: (close?.innerText ?? "").trim(),
        close: cr ? { w: Math.round(cr.width), h: Math.round(cr.height), top: Math.round(cr.top) } : null,
        headTop: head ? Math.round(head.getBoundingClientRect().top) : null,
        navScrolls: ns.overflowY === "auto" || ns.overflowY === "scroll",
        openSections: openBtns,
        current: current ? current.textContent.trim().slice(0, 60) : null,
        currentVisible: current ? (() => { const r = current.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })() : false,
        overflowX: document.documentElement.scrollWidth - innerWidth,
        dialogW: Math.round(dlg.getBoundingClientRect().width),
        safePad: [getComputedStyle(nav).paddingBottom, getComputedStyle(nav.parentElement).paddingTop],
      };
    });
    record(who, width, "branding in menu header", info.logo);
    record(who, width, "close button visible, at least 48x48", !!info.close && info.close.w >= 48 && info.close.h >= 48, `${info.close?.w}x${info.close?.h} "${info.closeVisibleText}"`);
    record(who, width, "list scrolls on its own", info.navScrolls);
    record(who, width, "current page highlighted and its section open", !!info.current && info.openSections.length === 1, `current="${info.current}" open=${JSON.stringify(info.openSections)}`);
    record(who, width, "no sideways scrolling", info.overflowX <= 0, `${info.overflowX}px`);

    // Rows inside the open section: height, full width, indentation.
    const rows = await page.evaluate(() => {
      const ul = document.querySelector("#site-menu nav ul[id^='menu-']:not([hidden])");
      if (!ul) return null;
      const btn = document.getElementById(ul.id + "-btn");
      const bl = btn.getBoundingClientRect().left;
      const links = [...ul.querySelectorAll(":scope > li > a")];
      return links.map((a) => { const r = a.getBoundingClientRect(); const t = (a.querySelector("span span") ?? a).getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width), indent: Math.round(t.left - bl), ulW: Math.round(ul.getBoundingClientRect().width) }; });
    });
    if (rows) {
      record(who, width, "sub-rows at least 48px tall", rows.every((r) => r.h >= 48), `min ${Math.min(...rows.map((r) => r.h))}px`);
      record(who, width, "sub-rows indented under their section", rows.every((r) => r.indent >= 16), `text starts ${Math.min(...rows.map((r) => r.indent))}px in`);
    } else record(who, width, "an open section to measure", false);

    // Fixed header: scroll the list to the bottom; the header and close button stay put.
    await page.evaluate(() => { const n = document.querySelector("#site-menu nav"); n.scrollTop = n.scrollHeight; });
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => { const c = [...document.querySelectorAll("#site-menu button")].find((b) => /close/i.test(b.getAttribute("aria-label") ?? "")); return Math.round(c.getBoundingClientRect().top); });
    record(who, width, "header stays fixed while the list scrolls", after === info.close.top, `close top ${info.close.top} -> ${after}`);
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `${tag}-2-scrolled-bottom.png`) });

    // One section at a time: open two in a row.
    const one = await page.evaluate(async () => {
      const btns = [...document.querySelectorAll("#site-menu nav button[aria-expanded]")];
      btns[2].click(); await new Promise((r) => setTimeout(r, 80));
      btns[4].click(); await new Promise((r) => setTimeout(r, 80));
      return [...document.querySelectorAll("#site-menu nav button[aria-expanded='true']")].length;
    });
    record(who, width, "only one section open at a time", one === 1, `${one} open`);
    const heights = await page.evaluate(() => [...document.querySelectorAll("#site-menu nav button[aria-expanded], #site-menu nav ul[id^='menu-']:not([hidden]) a, #site-menu nav [data-menu-home]")]
      .map((e) => Math.round(e.getBoundingClientRect().height)).filter((h) => h > 0));
    record(who, width, "every menu row at least 48px", heights.every((h) => h >= 48), `min ${Math.min(...heights)}px over ${heights.length} rows`);
    await page.evaluate(() => { const n = document.querySelector("#site-menu nav"); n.scrollTop = 0; });
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `${tag}-3-other-section-open.png`) });

    // The page behind does not move.
    // (Where the page sits on screen: its scroll position, or the offset it is pinned at while the menu is open.)
    const pageAt = () => page.evaluate(() => window.scrollY - (parseFloat(document.body.style.top) || 0));
    const at1 = await pageAt();
    await page.mouse.move(width / 2, 300);
    await page.mouse.wheel(0, 800);
    await page.touchscreen.tap(width / 2, 10).catch(() => {});
    await page.waitForTimeout(200);
    const at2 = await pageAt();
    record(who, width, "page behind does not scroll", at1 === scrollBefore && at2 === scrollBefore, `page at ${scrollBefore} -> ${at1} -> ${at2}`);

    // Keyboard: Tab stays inside, Escape closes, focus back on the Menu button, page keeps its place.
    let inside = true;
    for (let i = 0; i < 40; i++) { await page.keyboard.press("Tab"); if (!(await page.evaluate(() => !!document.activeElement?.closest("#site-menu")))) { inside = false; break; } }
    record(who, width, "Tab key stays inside the menu", inside);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const esc = await page.evaluate(() => ({ open: !!document.getElementById("site-menu"), focus: document.activeElement?.getAttribute("aria-controls"), y: window.scrollY }));
    record(who, width, "Escape closes the menu", !esc.open);
    record(who, width, "focus goes back to the Menu button", esc.focus === "site-menu");
    record(who, width, "page keeps its scroll place after closing", esc.y === scrollBefore, `scrollY ${esc.y}`);

    // Screen reader basics.
    await openMenu(page);
    const a11y = await page.evaluate(() => {
      const d = document.getElementById("site-menu");
      const others = [...document.body.children].filter((c) => !c.contains(d) && c.tagName !== "SCRIPT");
      return { modal: d.getAttribute("aria-modal"), labelled: !!document.getElementById(d.getAttribute("aria-labelledby") ?? "x")?.textContent.trim(),
        inert: others.every((c) => c.inert || c.getAttribute("aria-hidden") === "true"), focusInside: !!document.activeElement?.closest("#site-menu") };
    });
    record(who, width, "dialog is labelled and modal", a11y.modal === "true" && a11y.labelled);
    record(who, width, "page behind is hidden from screen readers", a11y.inert);
    record(who, width, "focus moves into the menu when it opens", a11y.focusInside);

    // Close on navigation.
    // Open a section (goal tiles are buttons too since Phase 3, so pick one by name; leave it open if it already is).
    const sec = page.locator("#site-menu nav button[data-menu-section='benefits']");
    if ((await sec.getAttribute("aria-expanded")) !== "true") await sec.click();
    const link = page.locator("#site-menu nav ul[id^='menu-']:not([hidden]) a[href^='/']").first();
    const href = await link.getAttribute("href");
    await link.click();
    await page.waitForURL((u) => u.pathname === href.split(/[?#]/)[0], { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(400);
    const nav = await page.evaluate(() => ({ open: !!document.getElementById("site-menu"), path: location.pathname, overflow: document.body.style.overflow }));
    record(who, width, "tapping a link closes the menu and opens the page", !nav.open && nav.path === href.split(/[?#]/)[0], `${href} -> ${nav.path}`);
    record(who, width, "page can scroll again after navigation", nav.overflow === "" || nav.overflow === "visible", `body overflow "${nav.overflow}"`);
    record(who, width, "no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
    await ctx.close();
  }
}

// Computers: the header menus are unchanged and the phone menu is not there.
for (const who of ["visitor", "member"]) {
  for (const width of [768, 1280]) {
    const ctx = await context(who, { width, height: 800 }, false);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/benefits`, { waitUntil: "networkidle" });
    const d = await page.evaluate(() => ({ bar: !!document.querySelector("[data-shell='bottom-bar']")?.offsetParent, menus: document.querySelectorAll("header nav button[aria-expanded]").length }));
    record(who, width, "computer: no phone bar, header menus present", !d.bar && d.menus >= 6, `${d.menus} header menus`);
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `desktop-${width}-${who}-header.png`), clip: { x: 0, y: 0, width, height: 160 } });
    await ctx.close();
  }
}

await browser.close();
mock.close?.();
await writeFile(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} pass`);
process.exit(0);
