// Mobile menu Phase 4 (owner, 1 Dec 2026): sign-in-aware phone menu. Visitors: Join for Free and Log In first.
// Members: photo, name, tier and what is verified, My FLAME Workspace, My Profile, Account settings, and shortcuts to their
// own things. A sign-in that ended shows a plain note and Log In back to the page. No change to sign-in, accounts or tiers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import ts from "typescript";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");
const load = async (f) => {
  const js = ts.transpileModule(await read(f), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
};
const M = await load("src/lib/mobile-menu.ts");
const minisites = await load("src/lib/minisites.ts");
const body = await read("src/components/MobileMenuBody.tsx");
const data = await read("src/lib/member-shell-data.ts");
const cacheFile = await read("src/lib/member-shell-cache.ts");
const layout = await read("src/app/layout.tsx");
const bar = await read("src/components/shell/MemberTabsNav.tsx");

const exists = (p) => access(new URL(`../src/app${p}/page.tsx`, import.meta.url)).then(() => true, () =>
  access(new URL(`../src/app/(member)${p}/page.tsx`, import.meta.url)).then(() => true, () =>
    access(new URL(`../src/app${p}/route.ts`, import.meta.url)).then(() => true, () => false)));

test("member shortcuts: businesses, business pages, listings, orders, messages, requests, referrals, membership", async () => {
  assert.deepEqual(M.MEMBER_SHORTCUTS.map((l) => l.label),
    ["My Businesses", "Business Pages", "My Listings", "My Orders", "Messages", "Requests & Quotes", "Referrals", "Membership"]);
  for (const l of M.MEMBER_SHORTCUTS) {
    assert.equal(l.who, "member", l.label);
    assert.equal(l.access, "member", l.label);
    assert.ok(l.icon, l.label);
    if (l.external) { assert.match(l.href, /^https:\/\/www\.marketplaceph\.com\//); continue; }
    assert.ok(await exists(l.href.split(/[?#]/)[0]), `no page for ${l.href}`);
  }
});

test("Business Pages reuses the existing signed-in link to the mini-website builder", () => {
  const bp = M.MEMBER_SHORTCUTS.find((l) => l.label === "Business Pages");
  assert.equal(bp.href, minisites.builderHref("/dashboard"));
  assert.doesNotMatch(bp.href, /token=|code=/);
});

test("member account card: photo, name, tier, verified, Workspace, Profile, Account settings, shortcuts, in that order", () => {
  const card = body.slice(body.indexOf('data-menu-account="member"'), body.indexOf('data-menu-account={sessionEnded'));
  const order = ["<MemberPhoto", "data-member-name", "{member.tier} member", "<VerifiedMark", 'href="/workspace"', ">My FLAME Workspace<", ">My Profile<", ">Account settings<", "MEMBER_SHORTCUTS.map"];
  let at = -1;
  for (const k of order) { const i = card.indexOf(k); assert.ok(i > at, k); at = i; }
  assert.match(body, /Verified business/);
  assert.match(body, /Email confirmed/);
  assert.match(body, /Not verified yet/);
});

test("missing profile details: initials when no photo or a broken photo, email name, Finish your profile", () => {
  assert.match(body, /if \(!src \|\| broken\) return <Avatar name=\{name\.split\(.*\} src=\{null\}/); // initials, capitalised for email names
  assert.match(body, /onError=\{\(\) => setBroken\(true\)\}/);
  assert.match(body, /member\.profileIncomplete && \(/);
  assert.match(data, /name: name \|\| \(user\.email \?\? "Member"\)\.split\("@"\)\[0\]/);
  assert.match(data, /profileIncomplete: !facts\.profile \|\| !name \|\| !p\.avatar_path/);
  assert.match(data, /\(p\.tier \|\| "free"\)/);
});

test("verified status is read only: existing columns and the existing is_vetted check; nothing is written", () => {
  assert.match(data, /select\("full_name, avatar_path, tier, email_verified_at(, member_code)?"\)/); // member_code: invite link (16 Dec 2026)
  assert.match(data, /supabase\.rpc\("is_vetted", \{ uid: user\.id \}\)/);
  // Phase 9: the same rule as is_vetted() in the 60-second store (a verified, approved business of their own).
  assert.match(cacheFile, /vetted: rows\.some\(\(b\) => b\.verified === true && b\.verification_status === "approved"\)/);
  const fn = data.slice(data.indexOf("async function factsFromSession"));
  assert.doesNotMatch(cacheFile, /\.(insert|update|upsert|delete)\(/);
  assert.doesNotMatch(fn, /\.(insert|update|upsert|delete)\(/);
  assert.doesNotMatch(fn, /auth\.(signOut|updateUser|admin)/);
});

test("visitors: Join for Free and Log In first; Log In comes back to the same page", () => {
  const guest = body.slice(body.indexOf('data-menu-account={sessionEnded'));
  assert.ok(guest.indexOf(">Join for Free<") < guest.indexOf('<form role="search"'));
  assert.match(body, /const NO_RETURN = \["\/", "\/login", "\/join"\]/);
});

test("ended sign-in: plain note, Log In first, and only when the cookie no longer opens a session", () => {
  assert.match(layout, /sessionEnded=\{signedIn && !member\}/);
  assert.match(bar, /<VisitorBar menu=\{menu\} sessionEnded=\{sessionEnded\} \/>/);
  assert.match(body, /data-session-ended[^>]*>\s*<b>You were signed out\.<\/b>/);
  const ended = body.slice(body.indexOf("{sessionEnded ? ("), body.indexOf(") : (", body.indexOf("{sessionEnded ? (")));
  assert.ok(ended.indexOf("{labels.login}") < ended.indexOf("Join for Free"), "Log In comes first after a sign-in ended");
});

test("Log Out uses the existing logout and can't be pressed twice", () => {
  assert.match(body, /<form action="\/auth\/logout" method="post"/);
  assert.match(body, /busy \? "Logging out…" : "Log Out"/);
});

test("public menu sections stay for members and visitors", () => {
  assert.match(body, /\{SECTIONS\.map\(\(s\) => \(/);
  assert.match(body, /QUICK_SHORTCUTS\.map/);
  assert.match(body, /GOAL_GROUPS\.map/);
});
