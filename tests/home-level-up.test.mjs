// Signed-in Home top (owner, 22 Dec 2026): "My FLAME PH" with level, points and progress, the Level up card with skipped
// setup steps and point tasks, and Discover FLAME PH. Checks the rules and that the point amounts match the database.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const js = async (p) => toUrl(ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const H = await import(await js("src/lib/home-progress.ts"));
const P = await import(await js("src/lib/ecosystem-points.ts"));

test("task points match FLAME_POINTS (0061) and growth POINTS", async () => {
  for (const t of H.DAILY_TASKS) assert.equal(t.points, P.FLAME_POINTS[t.type].points, t.type);
  for (const t of H.ONCE_TASKS) assert.equal(t.points, P.FLAME_POINTS[t.type].total ?? P.FLAME_POINTS[t.type].points, t.type);
  const growth = await read("src/lib/growth.ts");
  assert.match(growth, /referral: 50/);
  assert.match(growth, /event: 20/);
  assert.equal(H.REPEAT_TASKS.find((t) => t.key === "invite").points, 50);
  assert.equal(H.REPEAT_TASKS.find((t) => t.key === "event").points, 20);
});

test("daily limits match the 0061 rules", () => {
  for (const t of H.DAILY_TASKS) assert.match(P.FLAME_POINTS[t.type].rule, new RegExp(`Up to ${t.perDay} a day`), t.type);
});

test("level up list: one-time rewards first, unfinished daily tasks before finished, points left today", () => {
  const none = H.levelUpTasks({ today: {}, once: new Set() });
  assert.deepEqual(none.tasks.slice(0, 3).map((t) => t.key), ["profile", "business", "store"]);
  assert.equal(none.left, H.DAILY_TASKS.reduce((s, t) => s + t.points * t.perDay, 0));
  assert.equal(none.doneToday, 0);
  const some = H.levelUpTasks({ today: { post_created: 3, friend_added: 1 }, once: new Set(["member_profile_complete", "business_listed", "mph_store_opened"]) });
  assert.equal(some.tasks[0].key, "friend");
  assert.equal(some.tasks[0].note, "1 of 5 today");
  const post = some.tasks.find((t) => t.key === "post");
  assert.equal(post.done, true);
  assert.ok(some.tasks.indexOf(post) > some.tasks.findIndex((t) => !t.done && t.key === "react"));
  assert.equal(some.doneToday, 1);
  assert.equal(none.left - some.left, 3 * 3 + 2);
  // Counts above the daily limit never go negative.
  assert.equal(H.levelUpTasks({ today: { post_created: 9 }, once: new Set() }).tasks.find((t) => t.key === "post").note, "3 of 3 today");
});

test("Manila day starts at 16:00 UTC the day before", () => {
  assert.equal(H.manilaDayStart(new Date("2026-12-22T17:30:00Z")), "2026-12-22T16:00:00.000Z");
  assert.equal(H.manilaDayStart(new Date("2026-12-22T15:59:00Z")), "2026-12-21T16:00:00.000Z");
});

test("level progress within the current level", () => {
  assert.equal(P.levelPercent(0), 0);
  assert.equal(P.levelPercent(25), 50); // Bronze 0 -> Silver 50
  assert.equal(P.levelPercent(200), 50); // Gold 100 -> Platinum 300
  assert.equal(P.levelPercent(5000), 100);
});

test("Discover links are existing pages and Plus thresholds match POINT_UNLOCKS", async () => {
  const menu = await read("src/lib/mobile-menu.ts");
  const mini = H.DISCOVER.find((d) => d.key === "minisite");
  assert.ok(menu.includes(`href: "${mini.href}"`), "same Business Pages link as the menu");
  const min = Object.fromEntries(P.POINT_UNLOCKS.map((u) => [u.key, u.min]));
  assert.equal(H.DISCOVER.find((d) => d.key === "calc").plus, min.calculators_plus);
  assert.equal(H.DISCOVER.find((d) => d.key === "minisite").plus, min.minisite_plus);
  assert.equal(H.DISCOVER.find((d) => d.key === "pos").plus, min.pos_plus);
  for (const d of H.DISCOVER.filter((x) => x.href.startsWith("/") && !x.href.startsWith("/sso"))) {
    const path = d.href.split("#")[0].replace(/^\//, "");
    const roots = [`src/app/${path}/page.tsx`, `src/app/(member)/${path}/page.tsx`];
    const found = await Promise.any(roots.map((r) => read(r))).then(() => true, () => false);
    assert.ok(found, d.href);
  }
  assert.match(await read("src/app/account/page.tsx"), /id="member-id"/);
  assert.match(await read("src/app/account/rewards/page.tsx"), /id="invite"/);
});

test("Home: hero and Level up right after Stories, Discover just before Ecosystem Updates; no repeated Inbox button", async () => {
  const home = await read("src/app/(member)/home/page.tsx");
  const at = (s) => { const i = home.indexOf(s); assert.ok(i > 0, s); return i; };
  // Owner, 22 Dec 2026: new posts right under the hero, Discover FLAME PH moved to sit before the Ecosystem Updates.
  assert.ok(at("<HomeStories") < at("<HomeHello") && at("<HomeHello") < at("<LevelUp") && at("<LevelUp") < at("<HomeNews") && at("<HomeNews") < at("<DiscoverFlame") && at("<DiscoverFlame") < at("<EcosystemUpdates"));
  assert.match(home, /supabase\.rpc\("member_points"\)/);
  assert.match(home, /firstPage \? supabase\.from\("ecosystem_point_events"\)/);
  const hello = await read("src/components/home/HomeHello.tsx");
  assert.doesNotMatch(hello, /workspace\/inbox/);
  assert.match(hello, /role="progressbar"/);
  assert.match(hello, /grid-cols-4/);
});
