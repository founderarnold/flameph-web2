// Navigation Phase 9 (6 Dec 2026): accessibility and speed pass of the header, bottom bar, phone menu and Create sheet.
// Browser check: scripts/release/a11y-perf-check.mjs. These lock the decisions in the code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");

test("navigation links never prefetch: every page is built per visitor, so a prefetch is a wasted page build", async () => {
  for (const f of ["src/components/Header.tsx", "src/components/DesktopNav.tsx", "src/components/AccountMenu.tsx", "src/components/Footer.tsx",
    "src/components/KaFlameFab.tsx", "src/components/Logo.tsx", "src/components/MobileMenuBody.tsx", "src/components/shell/MemberTabsNav.tsx",
    "src/components/shell/HomeButton.tsx", "src/components/shell/CreateSheet.tsx", "src/components/PlatformList.tsx"]) {
    const src = await read(f);
    const links = src.match(/<Link\b[^>]*>/gs) ?? [];
    for (const l of links) assert.match(l, /prefetch=\{false\}/, `${f}: ${l.slice(0, 80)}`);
  }
});

test("reduced motion: back-to-top jumps instead of a smooth scroll", async () => {
  for (const f of ["src/components/shell/HomeButton.tsx", "src/components/shell/MemberTabsNav.tsx"]) {
    const src = await read(f);
    assert.doesNotMatch(src, /behavior: "smooth"/, f);
    assert.match(src, /behavior: scrollBehavior\(\)/, f);
  }
  assert.match(await read("src/components/shell/motion.ts"), /prefers-reduced-motion: reduce/);
});

test("one light theme (owner, 16 Dec 2026): no dark mode, so flame buttons keep white words; the ecosystem strip follows the theme", async () => {
  const css = await read("src/app/globals.css");
  assert.doesNotMatch(css, /prefers-color-scheme: dark/);
  assert.match(css, /\.btn-flame \{ background: var\(--flame-strong\); color: #fff; \}/);
  assert.match(await read("src/components/EcosystemFooter.tsx"), /border-b border-line bg-bg"/);
});

test("member facts for the menu: one store per member for 60 seconds, read only, live counts stay live", async () => {
  const c = await read("src/lib/member-shell-cache.ts");
  assert.match(c, /revalidate: 60, tags: \[shellTag\(userId\)\]/);
  assert.doesNotMatch(c, /\.(insert|update|upsert|delete)\(/);
  assert.match(c, /\.eq\("id", userId\)/);
  const d = await read("src/lib/member-shell-data.ts");
  for (const fn of ["unreadMessages", "inboxCount", "latestFeedAt", "menuMember"]) assert.match(d, new RegExp(`export const ${fn} = cache\\(`), fn);
  // The counts are never put in the store.
  assert.doesNotMatch(c, /unread_direct_messages|business_inquiries|friendships|feed_posts/);
});

test("a member's own changes clear their menu facts at once", async () => {
  for (const f of ["src/app/account/actions.ts", "src/app/account/onboarding-actions.ts", "src/app/account/business/actions.ts", "src/app/api/submit/route.ts", "src/app/auth/callback/route.ts"]) {
    assert.match(await read(f), /refreshMemberShell\(/, f);
  }
});

test("speed reports skip the sign-in check in middleware (they are anonymous)", async () => {
  const mw = await read("src/middleware.ts");
  assert.match(mw, /if \(path === "\/api\/monitor"\) return response;/);
  assert.doesNotMatch(await read("src/app/api/monitor/route.ts"), /getUser|getSession|cookies\(/);
});
