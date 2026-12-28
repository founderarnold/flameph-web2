// 0061: points for everyday FLAME PH activity, and the Plus extras points unlock. The database rules are tested on a
// local copy with supabase/tests/0061-database-tests.sql; this file checks that the amounts on screen match the
// migration, the unlocks, the Share button and the migration's safety.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = async (p) => toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const P = await import(await js("src/lib/ecosystem-points.ts"));
const sql = await read("supabase/migrations/0061_points_for_activity.sql");
const undo = await read("supabase/rollback/0061_points_for_activity_undo.sql");
const rewards = await read("src/app/account/rewards/page.tsx");
const points = await read("src/app/api/ecosystem/points/route.ts");
const share = await read("src/components/feed/ShareButton.tsx");
const card = await read("src/components/feed/PostCard.tsx");
const actions = await read("src/app/account/feed-actions.ts");
const strip = (s) => s.replace(/--.*$/gm, "");

test("the amounts the owner approved, in the app and in the database", () => {
  const body = strip(sql);
  const approved = {
    member_profile_complete: 20, business_listed: 30, mph_store_opened: 35, mph_first_product: 5, friend_added: 2,
    follower_gained: 1, following: 1, post_created: 3, post_media: 2, story_shared: 2, group_buy_posted: 10,
    reaction_given: 1, comment_given: 1, post_shared: 2, reaction_received: 1,
  };
  for (const [type, pts] of Object.entries(approved)) {
    assert.equal(P.FLAME_POINTS[type].points, pts, type);
    assert.match(body, new RegExp(`'${type}' then ${pts}\\b`), type);
  }
  // With the existing 15-point milestones: storefront 50, first product 20.
  assert.equal(P.FLAME_POINTS.mph_store_opened.total, 50);
  assert.equal(P.FLAME_POINTS.mph_first_product.total, 20);
  // NegosyoDepot's amounts are unchanged.
  for (const [type, r] of Object.entries(P.SITE_POINTS)) assert.match(body, new RegExp(`'${type}' then ${r.points}\\b`), type);
});

test("daily limits in the database match the words on screen", () => {
  const body = strip(sql);
  const limits = { friend_added: 5, follower_gained: 10, following: 5, post_created: 3, post_media: 3, story_shared: 3,
    group_buy_posted: 2, reaction_given: 5, comment_given: 5, post_shared: 5, reaction_received: 10, business_listed: 3 };
  for (const [type, n] of Object.entries(limits)) {
    assert.match(body, new RegExp(`'${type}' then ${n}\\b`), type);
    assert.match(P.FLAME_POINTS[type].rule, new RegExp(`\\b${n}\\b`), type);
  }
  assert.equal(P.SOCIAL_POINTS_DAY, 60);
  assert.match(body, /\+ w > 60/);
  assert.match(body, /\+ w > 100/);
  assert.match(body, /\+ w > 400/);
});

test("unlocks: 100, 300 and 750 points earned in total; spending never locks again", () => {
  assert.deepEqual(P.POINT_UNLOCKS.map((u) => [u.key, u.min]), [["calculators_plus", 100], ["minisite_plus", 300], ["pos_plus", 750]]);
  assert.deepEqual(P.pointUnlocks(0).map((u) => u.unlocked), [false, false, false]);
  assert.deepEqual(P.pointUnlocks(99)[0], { key: "calculators_plus", name: "Calculators Plus", min: 100, unlocked: false, toGo: 1, live: true });
  assert.deepEqual(P.pointUnlocks(300).map((u) => u.unlocked), [true, true, false]);
  assert.deepEqual(P.pointUnlocks(5000).map((u) => u.toGo), [0, 0, 0]);
  assert.equal(P.pointUnlocks(-3)[0].toGo, 100);
});

test("Rewards shows the unlocks, the basic tools stay free, and FLAME PH activity is counted", () => {
  assert.match(rewards, /pointUnlocks\(total\)/);
  assert.match(rewards, /data-point-unlocks/);
  assert.match(rewards, /stay free/);
  assert.match(rewards, /opens soon/);
  assert.match(rewards, /client === "flameph"/);
  assert.match(rewards, /activityTotal/);
  assert.match(rewards, /takes the points back/);
});

test("the points endpoint tells the other sites the unlocks", () => {
  assert.match(points, /unlocks: pointUnlocks\(earned\)/);
});

test("the Share button records a share, quietly, only for posts", () => {
  assert.match(share, /recordPostShare/);
  assert.match(share, /if \(postId\)/);
  assert.match(card, /postId=\{post\.id\}/);
  assert.match(actions, /export async function recordPostShare/);
  assert.match(actions, /from\("post_shares"\)\.upsert/);
  assert.match(actions, /ignoreDuplicates: true/);
});

test("migration: additive, RLS on the new table, helpers server-only, NegosyoDepot can't send FLAME PH types", () => {
  const body = strip(sql);
  assert.doesNotMatch(body, /\bdrop table\b|\bdelete from\b|\btruncate\b/i);
  assert.match(body, /alter table public\.post_shares enable row level security/);
  assert.match(body, /with check \(user_id = auth\.uid\(\)/);
  assert.match(body, /revoke all on function public\.flame_points\(text, uuid, text, text, uuid\) from public, anon, authenticated/);
  assert.match(body, /revoke all on function public\.flame_points_void\(text\) from public, anon, authenticated/);
  assert.match(body, /email_confirmed_at is not null and p\.status = 'active'/);
  assert.match(body, /ecosystem_switch\('points'\)/);
  assert.match(body, /exception when others then\s+raise warning/);
  assert.match(body, /p_type not in \('first_listing_approved', 'profile_complete', 'quote_answered_fast', 'deal_confirmed', 'deal_review'\)/);
  assert.equal((body.match(/create trigger points_/g) ?? []).length, 10);
  assert.doesNotMatch(strip(undo), /drop table/i);
  assert.match(undo, /x\.client = 'negosyodepot'/);
});

test("earning is visible: +N points pop-up, unlock card, this week's points", async () => {
  const pop = await read("src/components/points/PointsPop.tsx");
  const act = await read("src/app/account/points-actions.ts");
  const css = await read("src/app/globals.css");
  const digest = await read("src/app/api/cron/digest/route.ts");
  assert.match(pop, /\+\{pop\.n\} point/);
  assert.match(pop, /You unlocked \{card\.u\.name\}/);
  assert.match(pop, /<ShareAction path=\{`\/join/);
  // The first visit only remembers what is already unlocked.
  assert.match(pop, /if \(!Array\.isArray\(shown\)\)/);
  assert.match(act, /10 \* 60 \* 1000/);
  assert.match(act, /\.eq\("user_id", user\.id\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.points-pop/);
  for (const f of ["src/app/(member)/layout.tsx", "src/app/account/layout.tsx"]) assert.match(await read(f), /<PointsPop \/>/, f);
  for (const f of ["src/components/feed/PostReactions.tsx", "src/components/feed/ShareButton.tsx", "src/components/feed/CommentForm.tsx"]) assert.match(await read(f), /checkPoints/, f);
  assert.match(rewards, /You earned \{thisWeek\} points this week/);
  assert.match(rewards, /to go for \{nextUnlock\.name\}/);
  assert.match(digest, /You earned \$\{pts\} reward points this week/);
});

test("mini website pass: 300 in total to unlock, renews with 50 in the last 30 days", async () => {
  assert.deepEqual(P.MINISITE_PASS, { min: 300, days: 30, activeMin: 50 });
  assert.deepEqual(P.minisitePass(299, 500), { unlocked: false, active: false, last30: 500, toUnlock: 1, toRenew: 0 });
  assert.equal(P.minisitePass(300, 50).active, true);
  assert.deepEqual(P.minisitePass(900, 10), { unlocked: true, active: false, last30: 10, toUnlock: 0, toRenew: 40 });
  const route = await read("src/app/api/pages/pass/route.ts");
  assert.match(route, /verifySiteMessage\(PAGES_CLIENT, "pass", token\)/);
  assert.match(route, /member_id_for_verified_email/);
  assert.match(route, /status !== "active"/);
  assert.doesNotMatch(route, /full_name|member_code|balance/);
  assert.match(rewards, /data-minisite-pass/);
});

test("POS Plus check for FLAME POS: signed, by verified email, nothing else about the member", async () => {
  const route = await read("src/app/api/pos/plus/route.ts");
  assert.match(route, /verifySiteMessage\("flamepos", "plus", token\)/);
  assert.match(route, /member_id_for_verified_email/);
  assert.doesNotMatch(route, /full_name|member_code|balance/);
  assert.equal(P.POINT_UNLOCKS.find((u) => u.key === "pos_plus").min, 750);
  // POS stays unlimited: Plus never mentions limits on staff or branches.
  assert.doesNotMatch(P.POINT_UNLOCKS.find((u) => u.key === "pos_plus").extras, /more staff|more branches/i);
});

test("POS Plus daily summary goes through notify, only while POS Plus is unlocked, numbers and names only", async () => {
  const route = await read("src/app/api/pos/daily-summary/route.ts");
  assert.match(route, /verifySiteMessage\("flamepos", "daily-summary", token\)/);
  assert.match(route, /reason: "locked"/);
  assert.match(route, /notify\(userId as string, "sites"/);
  assert.match(route, /checkRateLimit\(req, "ecosystem_api"/);
  const privacy = await read("src/app/legal/privacy/page.tsx");
  assert.match(privacy, /FLAME POS Plus:/);
});
