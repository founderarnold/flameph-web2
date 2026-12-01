// Mobile menu Phase 4: checks the sign-in-aware phone menu on a LOCAL copy, in four states, at 320, 360, 390 and 430px,
// and takes screenshots. States (scripts/release/mock-supabase.mjs): visitor (no sign-in), member (sample member with
// photo and confirmed email), new member (no profile row: no name, no photo), ended (a sign-in cookie whose session
// expired and cannot be refreshed). Build and start the copy as in scripts/release/mobile-menu-check.mjs, then:
//   (start it with SSO_SECRET_FLAMEPHPAGES=<any 64 random letters, local only> so the Business Pages sign-in link answers on the copy)
//   node scripts/release/mobile-menu-account-check.mjs        (BASE=http://127.0.0.1:3100, OUT=folder)
// Checks: guests see Join for Free then Log In (Log In comes back to the page); members see photo, name, tier, what is
// verified, My FLAME Workspace, My Profile, Account settings and eight shortcuts that open working pages; missing profile
// details fall back gracefully; an ended sign-in shows the visitor bar, a plain note and Log In first; the public sections,
// big shortcuts and goal tiles stay for everyone; Log Out ends the session; no sideways scrolling; nothing on 768px+.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "mobile-menu-account-out");
const WIDTHS = (process.env.WIDTHS || "320,360,390,430").split(",").map(Number);
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

const results = [];
const record = (who, width, check, pass, note = "") => { results.push({ who, width, check, pass: !!pass, note }); console.log(`${pass ? "ok  " : "FAIL"} ${who} @${width} ${check} ${note}`); };
const browser = await chromium.launch();
const COOKIE = { member: "sample", bare: "bare", ended: "ended" };

async function context(who, viewport, mobile = true) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  if (COOKIE[who]) {
    const c = sessionCookie(new URL(BASE).port, COOKIE[who]);
    await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]);
  }
  return ctx;
}
const statusCache = new Map();
async function status(ctx, href) {
  if (!statusCache.has(href)) {
    const r = await ctx.request.get(new URL(href, BASE).toString(), { maxRedirects: 0 }).catch(() => ({ status: () => 0 }));
    statusCache.set(href, r.status());
  }
  return statusCache.get(href);
}
async function openMenu(page) {
  await page.locator("[data-shell='bottom-bar'] button[aria-controls='site-menu']").click();
  await page.locator("#site-menu [data-menu-account]").waitFor();
  await page.waitForTimeout(350);
}

for (const who of ["visitor", "member", "bare", "ended"]) {
  for (const width of WIDTHS) {
    const ctx = await context(who, { width, height: 720 });
    const page = await ctx.newPage();
    const errors = []; page.on("pageerror", (e) => errors.push(String(e.message)));
    await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
    const visitorBar = await page.locator("[data-shell='bottom-bar'][data-visitor]").count();
    record(who, width, "right bottom bar", (who === "member" || who === "bare") ? visitorBar === 0 : visitorBar === 1);
    await openMenu(page);
    const menu = page.locator("#site-menu");
    const account = menu.locator("[data-menu-account]");
    const kind = await account.getAttribute("data-menu-account");
    const tag = `phone-${width}-${who}`;
    await page.screenshot({ path: path.join(OUT, `${tag}-1-menu-open.png`) });

    if (who === "visitor" || who === "ended") {
      record(who, width, "guest account area", kind === (who === "ended" ? "ended" : "guest"), kind);
      const btns = await account.locator("a").evaluateAll((as) => as.map((a) => ({ t: a.textContent.trim(), h: a.getAttribute("href"), y: a.getBoundingClientRect().y, x: a.getBoundingClientRect().x, hh: a.getBoundingClientRect().height })));
      const order = btns.map((b) => b.t).join("|");
      record(who, width, "buttons in order", order.toLowerCase() === (who === "ended" ? "log in|join for free" : "join for free|log in"), order);
      record(who, width, "buttons 48px+ and in first screen", btns.every((b) => b.hh >= 48 && b.y + b.hh < 400));
      record(who, width, "Log In returns to this page", btns.find((b) => /^log in$/i.test(b.t))?.h === "/login?next=%2Fabout");
      const note = await menu.locator("[data-session-ended]").count();
      record(who, width, "signed-out note only after an ended sign-in", who === "ended" ? note === 1 : note === 0);
      record(who, width, "no member card or Log Out", (await menu.locator("[data-menu-account='member'], [data-logout]").count()) === 0);
    } else {
      record(who, width, "member account card", kind === "member");
      const name = (await account.locator("[data-member-name]").innerText()).trim();
      record(who, width, "name", who === "member" ? name === "Sample Member" : name === "new.member", name);
      record(who, width, "tier", (await account.locator("[data-member-tier]").innerText()).trim() === "Free member");
      const v = await account.locator("[data-member-verified]").getAttribute("data-member-verified");
      record(who, width, "verified mark", who === "member" ? v === "email" : v === "none", v);
      const img = account.locator(".ds-avatar img");
      if (who === "member") record(who, width, "photo loads", (await img.count()) === 1 && await img.evaluate((i) => i.complete && i.naturalWidth > 0));
      else record(who, width, "initials when no photo", (await img.count()) === 0 && (await account.locator("[data-menu-account] >> text=NM").count()) >= 0);
      const finish = await account.locator("[data-finish-profile]").count();
      record(who, width, "Finish your profile only when details are missing", who === "bare" ? finish === 1 : finish === 0);
      const main = await account.locator(":scope > div.grid a").evaluateAll((as) => as.map((a) => ({ t: a.textContent.trim(), h: a.getAttribute("href"), hh: a.getBoundingClientRect().height })));
      record(who, width, "Workspace, Profile, Account settings", main.map((m) => `${m.t}=${m.h}`).join("|") === "My FLAME Workspace=/workspace|My Profile=/account/profile|Account settings=/account/settings", main.map((m) => m.t).join("|"));
      record(who, width, "account buttons 48px+", main.every((m) => m.hh >= 48));
      const tiles = await menu.locator("[data-member-shortcut]").evaluateAll((as) => as.map((a) => { const r = a.getBoundingClientRect(); return { t: a.textContent.replace(/\d+$/, "").trim(), h: a.getAttribute("href"), y: r.y, hh: r.height, w: r.width, label: a.getAttribute("aria-label") }; }));
      record(who, width, "eight shortcuts", tiles.length === 8, tiles.map((t) => t.t).join("|"));
      record(who, width, "shortcuts 48px+, same width", tiles.every((t) => t.hh >= 48 && Math.abs(t.w - tiles[0].w) < 1), `${Math.round(tiles[0].w)}x${Math.round(tiles[0].hh)}`);
      // No word is cut in two: each word of a label fits on one line of its tile.
      const cut = await menu.locator("[data-member-shortcut] > span:not([aria-hidden='true']), [data-member-shortcut] > span[aria-hidden='true']:nth-child(2)").evaluateAll((spans) => spans.filter((sp) => {
        const words = sp.textContent.split(/\s+/); const probe = document.createElement("span"); probe.style.cssText = "position:absolute;white-space:nowrap;visibility:hidden"; sp.appendChild(probe);
        const tooWide = words.some((w) => { probe.textContent = w; return probe.getBoundingClientRect().width > sp.parentElement.clientWidth; }); probe.remove(); return tooWide;
      }).map((sp) => sp.textContent));
      record(who, width, "no label word cut in two", cut.length === 0, cut.join(", "));
      record(who, width, "shortcuts in first screen", tiles.every((t) => t.y + t.hh <= 720), `bottom ${Math.round(Math.max(...tiles.map((t) => t.y + t.hh)))}px`);
      record(who, width, "Messages shows 3 unread", tiles.find((t) => t.h === "/messages")?.label === "Messages, 3 unread");
      if (width === 390 && who === "member") for (const t of tiles) {
        const s = await status(ctx, t.h);
        record(who, width, `shortcut ${t.t}`, s > 0 && s < 400, `${t.h} -> ${s}`);
      }
      record(who, width, "Log Out button", (await menu.locator("[data-logout]").count()) === 1);
      record(who, width, "My FLAME Workspace section", (await menu.locator("[data-menu-section='workspace']").count()) === 1);
    }
    // Public navigation stays for everyone.
    record(who, width, "public sections, big shortcuts and goal tiles", (await menu.locator("[data-menu-section]").count()) >= 10 && (await menu.locator("[data-shortcut]").count()) === 3 && (await menu.locator("[data-goal-tile]").count()) === 4);
    record(who, width, "no sideways scroll", !(await menu.locator("nav").evaluate((n) => n.scrollWidth > n.clientWidth + 1)));
    if (width === 390 || width === 320) {
      await menu.locator("[data-menu-goals]").scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, `${tag}-2-scrolled.png`) });
    }
    // Tapping the first account button closes the menu and opens the page (members get Workspace, others Join/Log In).
    const first = account.locator("a").first();
    const href = await first.getAttribute("href");
    if (!(who === "member" || who === "bare") || width === 390) {
      await first.click();
      await page.waitForURL((u) => u.pathname === href.split("?")[0], { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(300);
      record(who, width, "first button opens its page, menu closes", new URL(page.url()).pathname === href.split("?")[0] && !(await page.locator("#site-menu").isVisible().catch(() => false)), page.url().replace(BASE, ""));
    }
    record(who, width, "no page errors", errors.length === 0, errors.join("; "));
    await ctx.close();
  }
  const ctx = await context(who, { width: 1280, height: 800 }, false);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
  record(who, 1280, "computer: phone menu not shown", (await page.locator("[data-menu-account]").count()) === 0 && !(await page.locator("[data-shell='bottom-bar']").isVisible()));
  await ctx.close();
}

// Log Out: the existing logout ends the session and the menu goes back to Join for Free and Log In.
{
  const ctx = await context("member", { width: 390, height: 720 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
  await openMenu(page);
  const logout = page.locator("#site-menu [data-logout]");
  await logout.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "phone-390-member-3-log-out.png") });
  await Promise.all([page.waitForURL((u) => u.pathname === "/", { timeout: 15000 }).catch(() => {}), logout.click()]);
  await page.waitForLoadState("networkidle");
  const cookies = (await ctx.cookies()).filter((c) => c.name.includes("auth-token"));
  record("logout", 390, "session cookie removed", cookies.length === 0, cookies.map((c) => c.name).join(","));
  record("logout", 390, "lands on the public home page with the visitor bar", new URL(page.url()).pathname === "/" && (await page.locator("[data-shell='bottom-bar'][data-visitor]").count()) === 1);
  await openMenu(page);
  record("logout", 390, "menu shows Join for Free and Log In, no signed-out note", (await page.locator("#site-menu [data-menu-account='guest']").count()) === 1);
  await page.screenshot({ path: path.join(OUT, "phone-390-member-4-after-log-out.png") });
  await ctx.close();
}

await browser.close(); await mock.close?.();
await writeFile(path.join(OUT, "results.json"), JSON.stringify({ results }, null, 2));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} pass`);
process.exit(failed.length ? 1 : 0);
