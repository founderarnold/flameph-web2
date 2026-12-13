// Mobile menu Phase 5 (My Workspaces): checks a LOCAL copy, signed in as sample members with different approved roles
// (scripts/release/mock-supabase.mjs PERSONAS), plus a visitor and an ordinary member.
//  1. Menu: the phone menu (390px) and the computer Account menu (1280px) show exactly the workspaces each person's
//     roles open, once each, with the role names under them.
//  2. Typing the address: every dashboard address is opened directly by every person (no menu). The SERVER must open it
//     only for people its own rule allows, and send everyone else to sign in, to "access denied", or show the page
//     without its tools ("First, get accredited").
// Build and start the copy as in scripts/release/mobile-menu-check.mjs, with a stand-in service key so admin pages run:
//   SUPABASE_SERVICE_ROLE_KEY=sample SSO_SECRET_FLAMEPHPAGES=<64 random letters> npx next start -p 3100
//   node scripts/release/my-workspaces-check.mjs        (BASE=http://127.0.0.1:3100, OUT=folder)

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie, PERSONAS } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "my-workspaces-out");
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

const PEOPLE = ["visitor", "member", ...Object.keys(PERSONAS)];
const NAMES = { visitor: "Visitor (not signed in)", member: "Ordinary member", founder: "Founder", admin: "Administrator", editor: "Content editor",
  chapter_leader: "Chapter leader", coordinator: "Chapter coordinator", reviewer: "National reviewer", finance: "Finance", tester: "Chapter tester",
  supplier: "Accredited supplier", maker: "Accredited toll manufacturer", applicant: "Partner applicant (not yet accredited)", brand: "MSME brand owner",
  multi: "Several roles (chapter leader + finance + tester + accredited supplier & toll manufacturer + business owner)" };

/** What My Workspaces should list for each person (the approved mapping). */
const P = ["/partner-us/offers", "/partner-us/commissions", "/partner-us/contracts", "/partner-us/territories"];
const MENU = {
  visitor: [], member: [], applicant: [],
  founder: ["/admin", "/admin/moderation", "/admin/partners"], admin: ["/admin", "/admin/moderation", "/admin/partners"],
  editor: ["/admin"], chapter_leader: ["/admin", "/admin/moderation"], coordinator: ["/admin/partners"], reviewer: ["/admin/partners"],
  finance: ["/admin/partners/commissions"], tester: ["/partner-us/samples"], supplier: P, maker: [P[0], "/partner-us/signature", ...P.slice(1)],
  brand: ["/account/business"],
  multi: ["/admin", "/admin/moderation", "/admin/partners/commissions", P[0], "/partner-us/signature", ...P.slice(1), "/partner-us/samples", "/account/business"],
};

/** Who each page's OWN server rule lets use it (from the page code; the menu plays no part). */
const ADMINS = ["founder", "admin"];
const ALLOWED = {
  "/admin": [...ADMINS, "editor", "chapter_leader", "multi"],
  "/admin/moderation": [...ADMINS, "chapter_leader", "multi"],
  "/admin/partners": [...ADMINS, "reviewer", "coordinator"],
  "/admin/partners/commissions": [...ADMINS, "reviewer", "finance", "multi"],
  "/partner-us/offers": ["supplier", "maker", "multi"],
  "/partner-us/commissions": ["supplier", "maker", "multi"],
  "/partner-us/territories": ["supplier", "maker", "multi"],
  "/partner-us/signature": ["maker", "multi"],
  "/partner-us/samples": [...ADMINS, "reviewer", "tester", "multi"],
  // Every member's own page: it lists only that member's own contracts / businesses (RLS: partner_user_id / owner_id).
  "/partner-us/contracts": PEOPLE.filter((p) => p !== "visitor"),
  "/account/business": PEOPLE.filter((p) => p !== "visitor"),
};

const results = [];
const record = (area, who, check, pass, note = "") => { results.push({ area, who, check, pass: !!pass, note }); console.log(`${pass ? "ok  " : "FAIL"} [${area}] ${who} ${check} ${note}`); };
const browser = await chromium.launch();

async function context(who, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  if (who !== "visitor") {
    const c = sessionCookie(new URL(BASE).port, who === "member" ? "sample" : who);
    await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]);
  }
  return ctx;
}

// ---- 1. The menus ----
for (const who of PEOPLE) {
  const want = MENU[who];
  // Phone
  {
    const ctx = await context(who, { width: 390, height: 800 }, true);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
    await page.locator("[data-shell='bottom-bar'] button[aria-controls='site-menu']").click();
    await page.locator("#site-menu [data-menu-account]").waitFor();
    const btn = page.locator("#site-menu [data-menu-section='dashboards']");
    const has = await btn.count();
    record("phone menu", who, "My Workspaces shown only when there is one", want.length ? has === 1 : has === 0);
    if (has) {
      record("phone menu", who, "titled My Workspaces", /My Workspaces/.test(await btn.innerText()));
      await btn.click();
      await page.waitForTimeout(250);
      const rows = await page.locator("#site-menu [data-workspace]").evaluateAll((els) => els.map((e) => ({ h: e.getAttribute("data-workspace"), t: e.innerText })));
      record("phone menu", who, "exactly the right workspaces, in order", JSON.stringify(rows.map((r) => r.h)) === JSON.stringify(want), rows.map((r) => r.h).join(" "));
      record("phone menu", who, "each row says which role opens it", rows.every((r) => r.t.split("\n").filter(Boolean).length >= 2));
      await page.locator("#site-menu [data-menu-section='dashboards']").evaluate((e) => e.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(OUT, `phone-390-${who}-my-workspaces.png`) });
    }
    await ctx.close();
  }
  // Computer
  if (who !== "visitor") {
    const ctx = await context(who, { width: 1280, height: 900 }, false);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
    await page.locator("button[aria-controls='menu-account']").first().click();
    await page.waitForTimeout(250);
    const rows = await page.locator("#menu-account [data-workspace]").evaluateAll((els) => els.map((e) => e.getAttribute("data-workspace")));
    record("computer Account menu", who, "exactly the right workspaces", JSON.stringify(rows) === JSON.stringify(want), rows.join(" "));
    if (want.length) await page.screenshot({ path: path.join(OUT, `desktop-1280-${who}-account-menu.png`) });
    await ctx.close();
  }
}

// ---- 2. Typing each dashboard address directly ----
const LOCKED = { "/partner-us/offers": /id="not-h"/, "/partner-us/commissions": /id="not-h"/, "/partner-us/territories": /id="not-h"/, "/partner-us/signature": /id="not-h"/ };
const matrix = [];
for (const who of PEOPLE) {
  const ctx = await context(who, { width: 390, height: 800 }, true);
  for (const href of Object.keys(ALLOWED)) {
    const r = await ctx.request.get(`${BASE}${href}`, { maxRedirects: 0 });
    const loc = r.headers().location ?? "";
    let outcome;
    if (r.status() >= 300 && r.status() < 400) outcome = /\/login/.test(loc) ? "sent to sign in" : /denied=1/.test(loc) ? "access denied" : `sent to ${new URL(loc, BASE).pathname}`;
    else if (r.status() !== 200) outcome = `error ${r.status()}`;
    else {
      const html = await r.text();
      if (LOCKED[href]?.test(html)) outcome = "page shown without partner tools (get accredited first)";
      else if (href === "/partner-us/samples" && !/id="new-h"/.test(html)) outcome = "page shown without tester tools";
      else if (href === "/admin/partners" && /has nothing to do here/.test(html)) outcome = "admin area shown with \"nothing to do here\" (no partner data)";
      else outcome = "opens";
    }
    const should = ALLOWED[href].includes(who);
    const pass = should ? outcome === "opens" : outcome !== "opens" && !outcome.startsWith("error");
    // A role sent to its own area (e.g. finance from Partner Desk to Commissions) is a refusal too.
    record("typed address", who, `${href} -> ${outcome}`, pass, should ? "(allowed)" : "(must be refused)");
    matrix.push({ who, href, should, outcome, pass });
  }
  await ctx.close();
}

await browser.close();
mock.close();
const failed = results.filter((r) => !r.pass);
await writeFile(path.join(OUT, "results.json"), JSON.stringify({ base: BASE, when: new Date().toISOString(), names: NAMES, results, matrix }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
