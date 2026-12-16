// Owner ask 16 Dec 2026: checks "Add FLAMEPH at my phone's home screen" and "Copy link & share FLAME PH to a friend" in the
// phone menu on a LOCAL copy (build + start as in scripts/release/mobile-menu-check.mjs), as a visitor and as the sample
// member, on Android and iPhone phones at 320/360/390/430px. Takes screenshots. node scripts/release/menu-install-share-check.mjs
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { startMock, sessionCookie } from "./mock-supabase.mjs";
import { loadPlaywright } from "./load-playwright.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "menu-install-share-out");
const WIDTHS = (process.env.WIDTHS || "320,360,390,430").split(",").map(Number);
const UA = {
  android: "Mozilla/5.0 (Linux; Android 14; SM-A156E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  messenger: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/480.0]",
};
const { chromium } = await loadPlaywright();
const mock = await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
let fails = 0;
const record = (tag, check, pass, note = "") => { if (!pass) fails++; console.log(`${pass ? "ok  " : "FAIL"} ${tag} ${check} ${note}`); };

for (const who of ["visitor", "member"]) for (const phone of ["android", "iphone", "messenger"]) for (const width of WIDTHS) {
  if (phone === "messenger" && width !== 390) continue;
  const ctx = await browser.newContext({ viewport: { width, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA[phone] });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  if (who === "member") { const c = sessionCookie(new URL(BASE).port); await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]); }
  // Android Chrome: pretend Chrome offered its install box, as it does on the live site.
  if (phone === "android") await ctx.addInitScript(() => {
    window.addEventListener("load", () => setTimeout(() => {
      const e = new Event("beforeinstallprompt"); e.prompt = async () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: "accepted" });
      window.dispatchEvent(e);
    }, 50));
  });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(String(e.message)));
  await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
  await page.waitForTimeout(200);
  // Members: the menu button in the phone header; visitors: Menu in the bottom bar.
  await page.locator("button[aria-controls='site-menu']:visible").first().click();
  const box = page.locator("#site-menu [data-menu-install-share]");
  await box.waitFor();
  const tag = `${who}-${phone}-${width}`;
  const order = await page.evaluate(() => {
    const y = (s) => document.querySelector(`#site-menu ${s}`)?.getBoundingClientRect().y ?? -1;
    return { goals: y("[data-menu-goals]"), btns: y("[data-menu-install-share]"), home: y("[data-menu-home]") };
  });
  record(tag, "after goal tiles, before Home", order.goals < order.btns && order.btns < order.home);
  const sideways = () => page.locator("#site-menu nav").evaluate((n) => n.scrollWidth > n.clientWidth + 1);
  const install = box.locator("[data-menu-action='install']");
  const share = box.locator("[data-menu-action='share']");
  record(tag, "buttons 48px+", (await install.boundingBox()).height >= 48 && (await share.boundingBox()).height >= 48);
  await box.scrollIntoViewIfNeeded();
  if (width === 390 || width === 320) await page.screenshot({ path: path.join(OUT, `${tag}-1-buttons.png`) });

  await install.click(); await page.waitForTimeout(150);
  const panel = box.locator("[data-install-panel]");
  if (phone === "android") {
    record(tag, "Android: one-tap Add now", await box.locator("[data-install-now]").isVisible());
  } else {
    record(tag, `${phone}: steps shown`, (await panel.getAttribute("data-install-panel")) === (phone === "iphone" ? "iphone-safari" : "inapp"));
  }
  record(tag, "no sideways scroll (install)", !(await sideways()));
  await panel.scrollIntoViewIfNeeded();
  if (width === 390 || width === 320) await page.screenshot({ path: path.join(OUT, `${tag}-2-install.png`) });
  if (phone === "android") {
    await box.locator("[data-install-now]").click(); await page.waitForTimeout(150);
    record(tag, "Android: Chrome box asked, then Done", (await page.evaluate(() => window.__prompted === true)) && /Done!/.test(await box.innerText()));
  }

  await share.click(); await page.waitForTimeout(150);
  const link = await box.locator("#fp-share-link").inputValue();
  record(tag, "link", who === "member" ? link.endsWith("/join?ref=FP-10023") : link === `${BASE}/`, link);
  record(tag, "SMS link", /^sms:\?&body=.*(join%3Fref%3DFP-10023|127\.0\.0\.1%3A3100%2F)/.test(await box.locator("[data-share-sms]").getAttribute("href")));
  record(tag, "Messenger link", (await box.locator("[data-share-messenger]").getAttribute("href")).startsWith("fb-messenger://share/?link="));
  await box.locator("[data-share-copy]").click(); await page.waitForTimeout(150);
  record(tag, "Copy works", (await page.evaluate(() => navigator.clipboard.readText())) === link && /Copied/.test(await box.locator("[data-share-copy]").innerText()));
  const tip = await box.locator("[data-points-tip]").innerText();
  record(tag, "points tip", who === "member" ? /50 points/.test(tip) && /500 points/.test(tip) : /Join free/.test(tip));
  record(tag, "no sideways scroll (share)", !(await sideways()));
  await box.locator("[data-share-invite]").scrollIntoViewIfNeeded();
  if (width === 390 || width === 320) await page.screenshot({ path: path.join(OUT, `${tag}-3-share.png`) });
  record(tag, "no page errors", errors.length === 0, errors.join(" | "));
  await ctx.close();
}

// Rewards page tips (member).
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA.android });
  const c = sessionCookie(new URL(BASE).port); await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }]);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/account/rewards#points-tips`, { waitUntil: "networkidle" });
  record("rewards-390", "tips shown", await page.locator("[data-points-tips]").isVisible());
  record("rewards-390", "invite link", (await page.locator("#fp-share-link").inputValue()).endsWith("/join?ref=FP-10023"));
  await page.locator("[data-share-invite]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "rewards-390-1-invite.png") });
  await page.locator("[data-points-tips]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "rewards-390-2-tips.png") });
  await ctx.close();
}
await browser.close(); mock.close?.();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
