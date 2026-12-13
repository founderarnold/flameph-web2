// Navigation Phase 9: accessibility, layout and speed check of the site's navigation (header, phone bottom bar, phone
// menu, Create sheet, Account menu, desktop menus) on a LOCAL copy, as a visitor and as the sample member
// (scripts/release/mock-supabase.mjs). Nothing leaves this computer.
//
// Build and start the copy as in scripts/release/mobile-menu-check.mjs (start it with SUPABASE_SERVICE_ROLE_KEY=sample and
// SSO_SECRET_FLAMEPHPAGES=<any 64 letters, local only>), then:
//   AXE=/path/to/axe.min.js node scripts/release/a11y-perf-check.mjs     (BASE=http://127.0.0.1:3100, OUT=folder)
// AXE is the axe-core accessibility engine (npm i axe-core in any folder); without it the automated WCAG rules are skipped.
//
// What it checks (WCAG 2.2 AA where a rule applies):
//   axe rules wcag2a/2aa/21a/21aa/22aa on the header, bottom bar, phone menu and Create sheet, light and dark;
//   target size (2.5.8: 24px minimum; the site's own goal is 44px); a visible focus ring; keyboard: skip link first,
//   menu and sheet open from the keyboard, focus starts on Close, stays inside, Escape closes and focus returns;
//   arrow keys in the menu; reduced motion (no slides, no smooth scrolling); the page behind does not scroll and keeps
//   its place; the phone's Back closes the menu/sheet without leaving the page; safe areas on the menu; folding phones,
//   tablets and computers from 280 to 1440px wide with no sideways scrolling; and network: how many database calls a page
//   makes for the navigation, and how many requests the navigation sends by itself (prefetches, opening the menu).

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { CALLS, startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "a11y-perf-out");
const AXE = process.env.AXE ? await readFile(process.env.AXE, "utf8") : null;
const { chromium } = await loadPlaywright();
await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

const results = [];
const metrics = {};
const record = (who, width, check, pass, note = "") => { results.push({ who, width, check, pass: !!pass, note: String(note) }); console.log(`${pass ? "ok  " : "FAIL"} ${who} @${width} ${check} ${note}`); };
const browser = await chromium.launch();

async function open(who, width, { height = 800, scheme = "light", motion = "no-preference", touch = width < 768, safe = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, colorScheme: scheme, reducedMotion: motion });
  await ctx.route(/^https:\/\/(?!127\.0\.0\.1)[^/]+\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>outside</title>" }));
  if (who === "member") {
    const c = sessionCookie(new URL(BASE).port, "sample");
    await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]);
  }
  const page = await ctx.newPage();
  if (safe) await (await ctx.newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", { insets: safe }).catch(() => {});
  return { ctx, page };
}
const go = async (page, p) => { await page.goto(BASE + p, { waitUntil: "networkidle" }); await page.waitForTimeout(150); };
const home = (who) => (who === "member" ? "/home" : "/");
const MENU_TAB = 'nav[data-shell="bottom-bar"] [data-tab="menu"]';
const CREATE_TAB = 'nav[data-shell="bottom-bar"] [data-tab="create"]';
async function openMenu(page) { await page.click(MENU_TAB); await page.waitForSelector('#site-menu nav[aria-label="Menu"]'); await page.waitForTimeout(200); }

// ---------- 1. Automated WCAG rules (axe) ----------
async function axe(page, include) {
  if (!AXE) return null;
  await page.evaluate(AXE);
  return page.evaluate(async (inc) => {
    const ctx = { include: inc.filter((s) => document.querySelector(s)).map((s) => [s]) };
    if (!ctx.include.length) return [];
    const r = await window.axe.run(ctx, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} :: ${n.failureSummary?.split("\n").slice(1, 2).join(" ").trim()}`) }));
  }, include);
}
const SHELL = ["header", 'nav[data-shell="bottom-bar"]', "#site-menu", "#create-sheet", "footer"];
async function axeChecks(who, width, scheme) {
  const { ctx, page } = await open(who, width, { scheme });
  await go(page, home(who));
  const states = [["page", async () => {}]];
  if (width < 768) {
    states.push(["menu open", async () => { await openMenu(page); }]);
    states.push(["menu section open", async () => { await page.click('[data-menu-section]'); await page.waitForTimeout(100); }]);
    states.push(["menu search", async () => { await page.fill("#menu-search", "puhunan"); await page.waitForTimeout(300); }]);
    if (who === "member") states.push(["create open", async () => { await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(150); await page.click(CREATE_TAB); await page.waitForSelector("#create-sheet"); }]);
  } else if (who === "member") {
    states.push(["account menu open", async () => { await page.click('header button[aria-haspopup="menu"], header [data-account-menu] button, header button:has-text("Account")'); await page.waitForTimeout(150); }]);
  }
  for (const [name, act] of states) {
    try { await act(); } catch (e) { record(who, width, `axe ${scheme} ${name}: could not open`, false, e.message.split("\n")[0]); continue; }
    const v = await axe(page, SHELL);
    if (v === null) { record(who, width, `axe ${scheme} ${name}`, true, "skipped (no AXE)"); continue; }
    record(who, width, `axe ${scheme} ${name}: no WCAG 2.2 AA violations`, v.length === 0, v.map((x) => `${x.id}(${x.impact}) ${x.nodes.join(" | ")}`).join(" || "));
  }
  await ctx.close();
}

// ---------- 2. Target size, accessible names, focus ring ----------
async function targets(page, scope) {
  return page.evaluate((sel) => {
    const out = [];
    for (const root of document.querySelectorAll(sel)) {
      for (const el of root.querySelectorAll("a[href], button, input, select, textarea, [role=button]")) {
        if (el.closest("[hidden]") || el.offsetParent === null && getComputedStyle(el).position !== "fixed") continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (el.classList.contains("sr-only")) continue;
        // Links inside running text are exempt from 2.5.8.
        const inline = el.tagName === "A" && getComputedStyle(el).display === "inline" && el.parentElement && /P|LI|SPAN/.test(el.parentElement.tagName) && (el.parentElement.textContent || "").trim().length > (el.textContent || "").trim().length + 10;
        const name = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ");
        out.push({ name: name.slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), inline, hidden: el.getAttribute("aria-hidden") === "true" || el.tabIndex < 0 });
      }
    }
    return out;
  }, scope);
}
async function targetChecks(who, width) {
  const { ctx, page } = await open(who, width);
  await go(page, home(who));
  const scopes = width < 768 ? [["header", "header"], ["bottom bar", 'nav[data-shell="bottom-bar"]']] : [["header", "header"]];
  if (width < 768) scopes.push(["menu", "#site-menu"]);
  for (const [label, sel] of scopes) {
    if (label === "menu") { await openMenu(page); for (const b of await page.$$("[data-menu-section]")) { await b.click(); await page.waitForTimeout(40); break; } }
    const t = (await targets(page, sel)).filter((x) => !x.hidden);
    const small = t.filter((x) => !x.inline && (x.w < 24 || x.h < 24));
    const under44 = t.filter((x) => !x.inline && (x.w < 44 || x.h < 44));
    const unnamed = t.filter((x) => !x.name);
    record(who, width, `${label}: every control at least 24x24px (WCAG 2.5.8)`, small.length === 0, `${t.length} controls; ${small.map((x) => `${x.name} ${x.w}x${x.h}`).join(", ")}`);
    record(who, width, `${label}: every control has a name`, unnamed.length === 0, unnamed.map((x) => `${x.w}x${x.h}`).join(", "));
    metrics[`targets ${who} ${width} ${label}`] = { controls: t.length, under44: under44.map((x) => `${x.name} ${x.w}x${x.h}`) };
  }
  await ctx.close();
}

async function focusRing(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { ok: false, what: "nothing focused" };
    const s = getComputedStyle(el);
    const ring = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 1) || (s.boxShadow && s.boxShadow !== "none");
    return { ok: ring, what: `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}" outline=${s.outlineStyle} ${s.outlineWidth} shadow=${s.boxShadow !== "none"}` };
  });
}

// ---------- 3. Keyboard and focus ----------
async function keyboardPhone(who, width) {
  const { ctx, page } = await open(who, width, { touch: false });
  await go(page, home(who));
  await page.keyboard.press("Tab");
  const first = await page.evaluate(() => document.activeElement?.textContent?.trim());
  record(who, width, "first Tab lands on Skip to content", first === "Skip to content", first);
  const ring = await focusRing(page);
  record(who, width, "skip link shows a focus ring", ring.ok, ring.what);
  // Open the menu from the keyboard.
  await page.focus(MENU_TAB);
  const tabRing = await focusRing(page);
  record(who, width, "Menu tab shows a focus ring", tabRing.ok, tabRing.what);
  await page.keyboard.press("Enter");
  await page.waitForSelector('#site-menu nav[aria-label="Menu"]');
  await page.waitForTimeout(150);
  const onClose = await page.evaluate(() => document.activeElement?.closest("#site-menu") && /close/i.test(document.activeElement.getAttribute("aria-label") || ""));
  record(who, width, "menu opens with Enter; focus starts on Close", onClose);
  let escaped = 0, rings = 0, count = 0;
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const s = await page.evaluate(() => !!document.activeElement?.closest("#site-menu"));
    if (!s) escaped++;
    if ((await focusRing(page)).ok) rings++;
    count++;
  }
  record(who, width, "Tab stays inside the open menu (60 presses)", escaped === 0, `${escaped} escaped`);
  record(who, width, "every focused menu control shows a focus ring", rings === count, `${rings}/${count}`);
  // Arrow keys.
  await page.focus('#site-menu [data-menu-section]');
  const before = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 30));
  await page.keyboard.press("ArrowDown");
  const after = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 30));
  record(who, width, "Arrow Down moves to the next menu row", before !== after, `${before} -> ${after}`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const back = await page.evaluate((sel) => !document.querySelector("#site-menu") && document.activeElement === document.querySelector(sel), MENU_TAB);
  record(who, width, "Escape closes the menu; focus returns to Menu", back);
  if (who === "member") {
    await page.focus(CREATE_TAB);
    await page.keyboard.press("Enter");
    await page.waitForSelector("#create-sheet");
    await page.waitForTimeout(100);
    let out = 0;
    for (let i = 0; i < 25; i++) { await page.keyboard.press("Tab"); if (!(await page.evaluate(() => !!document.activeElement?.closest("#create-sheet")))) out++; }
    record(who, width, "Tab stays inside the Create sheet", out === 0, `${out} escaped`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    record(who, width, "Escape closes Create; focus returns to Create", await page.evaluate((sel) => !document.querySelector("#create-sheet") && document.activeElement === document.querySelector(sel), CREATE_TAB));
  }
  // Screen readers: the page behind is out of reach while the menu is open.
  await openMenu(page);
  const behind = await page.evaluate(() => [...document.body.children].filter((c) => !c.contains(document.querySelector("#site-menu")) && c.tagName !== "SCRIPT" && !c.inert).map((c) => c.tagName + (c.id ? "#" + c.id : "")));
  record(who, width, "page behind is inert while the menu is open (screen readers and Tab)", behind.length === 0, behind.join(","));
  const dlg = await page.evaluate(() => { const d = document.querySelector("#site-menu"); return { role: d.getAttribute("role"), modal: d.getAttribute("aria-modal"), name: document.getElementById(d.getAttribute("aria-labelledby"))?.textContent }; });
  record(who, width, "menu is a named modal dialog", dlg.role === "dialog" && dlg.modal === "true" && !!dlg.name, JSON.stringify(dlg));
  await ctx.close();
}

async function keyboardDesktop(who, width) {
  const { ctx, page } = await open(who, width);
  await go(page, home(who));
  await page.keyboard.press("Tab");
  record(who, width, "first Tab lands on Skip to content", await page.evaluate(() => document.activeElement?.textContent?.trim() === "Skip to content"));
  await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  record(who, width, "Skip to content moves to the main content", await page.evaluate(() => location.hash === "#main"));
  await go(page, home(who));
  // Every header control on the way shows a focus ring.
  let rings = 0, n = 0; const bad = [];
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    const inHeader = await page.evaluate(() => !!document.activeElement?.closest("header"));
    if (!inHeader) break;
    n++;
    const r = await focusRing(page);
    if (r.ok) rings++; else bad.push(r.what);
  }
  record(who, width, "every header control shows a focus ring", n > 0 && rings === n, `${rings}/${n} ${bad.join("; ")}`);
  // A desktop menu opens with Enter and closes with Escape, focus back on its button.
  const btn = page.locator("header nav button[aria-expanded]").first();
  if (await btn.count()) {
    await btn.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    const opened = await btn.getAttribute("aria-expanded");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const closed = await btn.getAttribute("aria-expanded");
    const focusBack = await btn.evaluate((b) => document.activeElement === b);
    record(who, width, "desktop menu: Enter opens, Escape closes, focus returns", opened === "true" && closed === "false" && focusBack, `${opened}/${closed}/${focusBack}`);
  }
  await ctx.close();
}

// ---------- 4. Reduced motion ----------
async function reducedMotion(who, width) {
  const { ctx, page } = await open(who, width, { motion: "reduce" });
  await go(page, who === "member" ? "/home" : "/news");
  const bar = await page.evaluate(() => getComputedStyle(document.querySelector('nav[data-shell="bottom-bar"]')).transitionDuration);
  record(who, width, "reduced motion: bottom bar does not slide", /^0s(, 0s)*$/.test(bar), bar);
  await openMenu(page);
  const chev = await page.evaluate(() => [...document.querySelectorAll("#site-menu svg.transition-transform")].map((s) => getComputedStyle(s).transitionDuration).filter((d) => !/^0s/.test(d)));
  record(who, width, "reduced motion: menu arrows do not animate", chev.length === 0, chev.join(","));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  if (who === "member") {
    // Tapping Home on the feed goes back to the top: at once, not with a smooth scroll.
    await page.evaluate(() => window.scrollTo(0, 1200));
    await page.waitForTimeout(100);
    const startY = await page.evaluate(() => window.scrollY);
    await page.click('nav[data-shell="bottom-bar"] [data-tab="home"]');
    await page.waitForTimeout(40);
    const y = await page.evaluate(() => window.scrollY);
    record(who, width, "reduced motion: Home tab jumps to the top without a smooth scroll", startY === 0 || y === 0, `from ${startY} -> ${y} after 40ms`);
  }
  const smooth = await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  record(who, width, "reduced motion: page scrolling is not smooth", smooth !== "smooth", smooth);
  await ctx.close();
}

// ---------- 5. Scroll lock, menu scrolling, Back, safe areas ----------
async function scrollAndBack(who, width) {
  const { ctx, page } = await open(who, width, { height: 700 });
  await go(page, "/news");
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(100);
  const y0 = await page.evaluate(() => window.scrollY);
  const url0 = page.url();
  await openMenu(page);
  // Open the longest section so the list is taller than the screen.
  const secs = await page.$$("[data-menu-section]");
  if (secs.length) { await secs[0].click(); await page.waitForTimeout(80); }
  const box = await page.locator('#site-menu nav[aria-label="Menu"]').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(250);
  const st = await page.evaluate(() => ({ list: document.querySelector('#site-menu nav[aria-label="Menu"]').scrollTop, tall: document.querySelector('#site-menu nav[aria-label="Menu"]').scrollHeight, view: document.querySelector('#site-menu nav[aria-label="Menu"]').clientHeight, page: -parseInt(document.body.style.top || "0", 10), fixed: document.body.style.position }));
  record(who, width, "menu list scrolls on its own", st.tall <= st.view || st.list > 0, `scrollTop ${st.list}, ${st.tall}/${st.view}`);
  record(who, width, "page behind is locked while the menu is open", st.fixed === "fixed" && st.page === y0, JSON.stringify(st));
  const head = await page.locator("[data-menu-header]").boundingBox();
  record(who, width, "menu header with Close stays in view while the list scrolls", head && head.y >= 0 && head.y < 60, head && Math.round(head.y));
  await page.goBack();
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ open: !!document.querySelector("#site-menu"), y: window.scrollY }));
  record(who, width, "phone Back closes the menu and stays on the page", !after.open && page.url() === url0, `${page.url()} open=${after.open}`);
  record(who, width, "page keeps its place after the menu closes", Math.abs(after.y - y0) <= 2, `${y0} -> ${after.y}`);
  if (who === "member") {
    await page.click(CREATE_TAB);
    await page.waitForSelector("#create-sheet");
    await page.goBack();
    await page.waitForTimeout(300);
    record(who, width, "phone Back closes Create and stays on the page", !(await page.$("#create-sheet")) && page.url() === url0, page.url());
  }
  await ctx.close();
  // Safe areas: the menu header clears the notch, the list ends above the home indicator.
  const s = await open(who, width, { safe: { top: 47, bottom: 34, left: 0, right: 0 } });
  await go(s.page, "/news");
  await openMenu(s.page);
  const pad = await s.page.evaluate(() => ({ top: getComputedStyle(document.querySelector('#site-menu [style*="safe-area-inset-top"]')).paddingTop, bottom: getComputedStyle(document.querySelector('#site-menu nav[aria-label="Menu"]')).paddingBottom }));
  record(who, width, "menu clears the notch and the home indicator (safe areas)", parseFloat(pad.top) >= 47 && parseFloat(pad.bottom) >= 34 + 32, JSON.stringify(pad));
  await s.ctx.close();
}

// ---------- 6. Widths: folding phones, tablets, computers ----------
const WIDTHS = [[280, 653, "Galaxy Fold cover"], [320, 640, "small phone"], [344, 882, "Z Fold cover"], [360, 780, "Android"], [390, 844, "iPhone"], [412, 915, "Pixel"], [430, 932, "iPhone Max"],
  [540, 720, "Surface Duo"], [600, 960, "small tablet"], [673, 841, "Z Fold open"], [717, 512, "Pixel Fold open"], [768, 1024, "iPad mini"], [820, 1180, "iPad Air"], [884, 1104, "Pixel Fold open wide"],
  [1024, 768, "iPad landscape"], [1280, 800, "laptop"], [1440, 900, "desktop"]];
async function widths(who) {
  const pages = who === "member" ? ["/home", "/workspace", "/news", "/benefits", "/account/profile"] : ["/", "/news", "/benefits", "/join", "/explore"];
  for (const [w, h, name] of WIDTHS) {
    const { ctx, page } = await open(who, w, { height: h });
    const wide = [];
    for (const p of pages) {
      await go(page, p);
      const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, header: document.querySelector("header").scrollWidth > document.querySelector("header").clientWidth + 1 }));
      if (o.sw > o.iw || o.header) wide.push(`${p} ${o.sw}/${o.iw}${o.header ? " header" : ""}`);
    }
    record(who, w, `${name}: no sideways scrolling on ${pages.length} pages`, wide.length === 0, wide.join(", "));
    const bar = await page.evaluate(() => { const b = document.querySelector('nav[data-shell="bottom-bar"]'); return b && getComputedStyle(b).display !== "none"; });
    record(who, w, `${name}: bottom bar ${w < 768 ? "shown" : "hidden (header menus instead)"}`, w < 768 ? bar : !bar);
    if (w < 768) {
      await openMenu(page);
      const m = await page.evaluate(() => { const d = document.querySelector("#site-menu > div:last-child"); const r = d.getBoundingClientRect(); return { w: Math.round(r.width), over: d.scrollWidth > d.clientWidth + 1, vw: innerWidth }; });
      record(who, w, `${name}: menu fits the screen`, !m.over && m.w <= m.vw, JSON.stringify(m));
      // No word is split across two lines (e.g. "Businesse / s") in the menu's buttons and shortcuts.
      const split = await page.evaluate(() => {
        const bad = [];
        for (const el of document.querySelectorAll("#site-menu a, #site-menu button")) {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const re = /\S+/g; let mm;
            while ((mm = re.exec(n.textContent))) {
              const r = document.createRange(); r.setStart(n, mm.index); r.setEnd(n, mm.index + mm[0].length);
              const tops = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
              if (tops.size > 1) bad.push(mm[0]);
            }
          }
        }
        return bad;
      });
      record(who, w, `${name}: no word in the menu is split across two lines`, split.length === 0, split.join(", "));
      if (w === 280 || w === 673) await page.screenshot({ path: path.join(OUT, `${who}-${w}-menu.png`) });
    }
    if ([280, 673, 768, 1024].includes(w)) { await go(page, home(who)); await page.screenshot({ path: path.join(OUT, `${who}-${w}-home.png`) }); }
    await ctx.close();
  }
  // Landscape phone.
  const { ctx, page } = await open(who, 740, { height: 360, safe: { top: 0, bottom: 21, left: 47, right: 47 } });
  await go(page, home(who));
  await openMenu(page);
  const ls = await page.evaluate(() => { const n = document.querySelector('#site-menu nav[aria-label="Menu"]'); return { view: n.clientHeight, scroll: n.scrollHeight > n.clientHeight, over: document.documentElement.scrollWidth > innerWidth }; });
  record(who, 740, "landscape phone: menu list scrolls, nothing sideways", ls.view > 100 && !ls.over, JSON.stringify(ls));
  await ctx.close();
}

// ---------- 7. Network and speed ----------
async function network(who, width, p) {
  const { ctx, page } = await open(who, width);
  const reqs = [];
  page.on("request", (r) => reqs.push({ url: r.url(), type: r.resourceType(), prefetch: !!r.headers()["next-router-prefetch"] || false, rsc: r.url().includes("_rsc=") || !!r.headers()["rsc"], at: Date.now() }));
  const sizes = { script: 0, document: 0, css: 0 };
  page.on("response", async (r) => {
    const t = r.request().resourceType();
    if (!["script", "document", "stylesheet"].includes(t) || !r.url().startsWith(BASE)) return;
    const len = Number((await r.allHeaders())["content-length"] || 0) || (await r.body().catch(() => Buffer.alloc(0))).length;
    sizes[t === "stylesheet" ? "css" : t] += len;
  });
  // Warm the server once so the first-build cost does not count.
  await page.goto(BASE + p, { waitUntil: "networkidle" });
  reqs.length = 0; CALLS.length = 0;
  for (const k of Object.keys(sizes)) sizes[k] = 0;
  const t0 = Date.now();
  await page.goto(BASE + p, { waitUntil: "load" });
  const timing = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; return { ttfb: Math.round(n.responseStart - n.requestStart), dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) }; });
  const docCalls = CALLS.filter((c) => c.at <= t0 + timing.ttfb + 50).length;
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(2500); // idle time: menu preload, prefetches of links in view
  const pageCalls = CALLS.length;
  const rest = (CALLS.map((c) => `${c.method} ${c.path}${c.path.includes("rpc") || c.path.includes("auth") ? "" : ""}`));
  const navPrefetch = reqs.filter((r) => r.rsc).length;
  const m = { page: p, ttfb: timing.ttfb, dcl: timing.dcl, load: timing.load, dbCallsForPage: docCalls, dbCallsTotal: pageCalls, rscPrefetches: navPrefetch, requests: reqs.length, kbJs: Math.round(sizes.script / 1024), kbHtml: Math.round(sizes.document / 1024), calls: [...new Set(rest)].sort() };
  if (width < 768) {
    reqs.length = 0; CALLS.length = 0;
    const s = Date.now();
    await page.click(MENU_TAB);
    await page.waitForSelector('#site-menu nav[aria-label="Menu"]');
    m.menuOpenMs = Date.now() - s;
    await page.waitForTimeout(1500);
    m.menuOpenRequests = reqs.length; m.menuOpenRsc = reqs.filter((r) => r.rsc).length; m.menuOpenDbCalls = CALLS.length;
    // Open every section once, as a curious person would.
    reqs.length = 0; CALLS.length = 0;
    for (const b of await page.$$("[data-menu-section]")) { await b.click(); await page.waitForTimeout(120); }
    await page.fill("#menu-search", "trabaho"); await page.waitForTimeout(600);
    m.menuBrowseRequests = reqs.length; m.menuBrowseDbCalls = CALLS.length;
    if (who === "member") {
      await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
      reqs.length = 0; CALLS.length = 0;
      await page.click(CREATE_TAB); await page.waitForSelector("#create-sheet"); await page.waitForTimeout(1200);
      m.createOpenRequests = reqs.length; m.createOpenDbCalls = CALLS.length;
    }
  }
  // Tapping a tab: time until the next page is on screen (prefetches or not, the page must answer quickly).
  if (width < 768 && p !== "/workspace") {
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    const target = who === "member" ? "workspace" : "explore";
    try {
      const before = await page.evaluate(() => document.querySelector("main")?.textContent?.length);
      const s = Date.now();
      await page.click(`nav[data-shell="bottom-bar"] [data-tab="${target}"]`, { timeout: 5000 });
      await page.waitForURL((u) => u.pathname === `/${target}`, { timeout: 10000 });
      await page.waitForFunction((n) => document.querySelector("main")?.textContent?.length !== n, before, { timeout: 10000 });
      m.tabTapToPageMs = Date.now() - s;
    } catch (e) { m.tabTapToPageMs = `not measured: ${e.message.split("\n")[0]}`; }
  }
  metrics[`network ${who} ${width} ${p}`] = m;
  console.log(`net  ${who} @${width} ${p} ${JSON.stringify({ ...m, calls: m.calls.length })}`);
  await ctx.close();
  return m;
}

const only = (process.env.ONLY || "axe,targets,keyboard,motion,scroll,widths,network").split(",");
for (const who of ["visitor", "member"]) {
  if (only.includes("axe")) for (const w of [360, 1280]) for (const scheme of ["light", "dark"]) await axeChecks(who, w, scheme);
  if (only.includes("targets")) for (const w of [320, 390, 1280]) await targetChecks(who, w);
  if (only.includes("keyboard")) { await keyboardPhone(who, 390); await keyboardDesktop(who, 1280); }
  if (only.includes("motion")) await reducedMotion(who, 390);
  if (only.includes("scroll")) await scrollAndBack(who, 390);
  if (only.includes("widths")) await widths(who);
  if (only.includes("network")) for (const p of who === "member" ? ["/home", "/workspace", "/news"] : ["/", "/news"]) { await network(who, 390, p); await network(who, 1280, p); }
}

const failed = results.filter((r) => !r.pass);
await writeFile(path.join(OUT, "results.json"), JSON.stringify({ base: BASE, at: new Date().toISOString(), axe: !!AXE, passed: results.length - failed.length, failed: failed.length, results, metrics }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? `; ${failed.length} failed` : ""}. Results in ${OUT}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
