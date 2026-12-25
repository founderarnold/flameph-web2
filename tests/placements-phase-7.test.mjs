// Workshop Pilot Phase 7: ad placements without touching the shell. The database rules are tested on a local copy
// with supabase/tests/0051-database-tests.sql; this file checks the app side, the mounts and the migration's safety.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { execSync } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const root = fileURLToPath(new URL("..", import.meta.url));
async function filesContaining(paths, pattern) {
  const matches = [];
  async function visit(path) {
    const full = resolve(root, path);
    const entries = await readdir(full, { withFileTypes: true });
    for (const entry of entries) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) await visit(child);
      else if (entry.isFile() && pattern.test(await read(child))) matches.push(child.replaceAll("\\", "/"));
    }
  }
  for (const path of paths) {
    if (/\.[a-z]+$/i.test(path)) { if (pattern.test(await read(path))) matches.push(path); }
    else await visit(path);
  }
  return matches.sort();
}
const load = async (p) => {
  const js = ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
};
const P = await load("src/lib/placements.ts");
const C = await load("src/lib/campaigns.ts");
const sql = await read("supabase/migrations/0051_ad_placements.sql");
const undo = await read("supabase/rollback/0051_ad_placements_undo.sql");
const slot = await read("src/components/sponsors/PlacementSlot.tsx");
const server = await read("src/lib/placements-server.ts");

const CITIES = [
  { code: "0402109000", name: "Imus City", province: "Cavite", region: "0400000000" },
  { code: "0402105000", name: "Cavite City", province: "Cavite", region: "0400000000" },
  { code: "0403405000", name: "Calamba City", province: "Laguna", region: "0400000000" },
  { code: "0304926000", name: "San Jose City", province: "Nueva Ecija", region: "0300000000" },
  { code: "0306918000", name: "San Jose", province: "Tarlac", region: "0300000000" },
  { code: "0401022000", name: "San Jose", province: "Batangas", region: "0400000000" },
  { code: "1380600000", name: "Manila", province: "Metro Manila", region: "1300000000" },
];
const PROVS = [{ code: "0402100000", name: "Cavite", region: "0400000000" }, { code: "1300000000", name: "Metro Manila", region: "1300000000" }];
const REGS = [{ code: "1300000000", names: ["Metro Manila (NCR)", "NCR"] }, { code: "0400000000", names: ["Calabarzon (Region IV-A)", "Calabarzon"] }];
const at = (q) => P.resolvePlace(q, CITIES, PROVS, REGS);

test("the chapter search names one place or nothing (no guessing)", () => {
  assert.deepEqual(at("Imus"), { level: "city", code: "0402109000", label: "Imus City, Cavite" });
  assert.equal(at("City of Imus")?.code, "0402109000");
  assert.equal(at("imus city")?.code, "0402109000");
  assert.equal(at("Imus, Cavite")?.code, "0402109000");
  assert.deepEqual(at("Cavite"), { level: "province", code: "0402100000", label: "Cavite" }, "Cavite is the province, not Cavite City");
  assert.equal(at("Cavite City")?.code, "0402105000");
  assert.equal(at("NCR")?.level, "region");
  assert.equal(at("calabarzon")?.code, "0400000000");
  assert.equal(at("San Jose"), null, "two towns called San Jose: no card");
  assert.equal(at("San Jose, Batangas")?.code, "0401022000");
  assert.equal(at("San Jose City")?.code, "0304926000");
  for (const q of ["", "   ", "Quezon Province", "Cebu City", "x".repeat(200), "Imus, Laguna"]) assert.equal(at(q), null, q);
});

test("region pages map to the official region codes", () => {
  assert.deepEqual(P.REGION_PAGE_CODES, { ncr: "1300000000", calabarzon: "0400000000", "central-luzon": "0300000000" });
  assert.equal(P.tierLabel("featured"), "Featured Event Sponsor");
  assert.equal(P.tierLabel("weird"), "Sponsor");
  assert.equal(P.listingHref("cavite-coffee"), "/members/cavite-coffee");
});

test("the homepage spotlight is saved without an area; city pages keep theirs", () => {
  assert.equal(C.usesArea("home_sponsor_spotlight"), false);
  assert.equal(C.usesArea("event_meet_sponsors"), false);
  assert.equal(C.usesArea("chapter_locality"), true);
  const values = { kind: "workshop_sponsor", business_id: "22222222-0000-0000-0000-000000000001", application_id: "x", source: "listing:", headline: "Try our cold brew",
    cta: "View products", destination_url: "https://www.flameph.org/members/cavite-coffee", placement: ["home_sponsor_spotlight", "chapter_locality"], area: ["city:0402109000"] };
  const get = (k) => (Array.isArray(values[k]) ? values[k][0] : values[k]) ?? "";
  const getAll = (k) => (Array.isArray(values[k]) ? values[k] : values[k] ? [values[k]] : []);
  const { input } = C.campaignInputFromForm(get, getAll);
  assert.deepEqual(input.placements, [{ placement: "home_sponsor_spotlight", category: null }, { placement: "chapter_locality", city_code: "0402109000", category: null }]);
});

test("the migration is additive and visitors get only the two read functions", () => {
  const body = sql.replace(/--.*$/gm, "");
  assert.doesNotMatch(body, /\b(drop|truncate|delete|insert|update|alter\s+table)\b/i);
  const anon = [...body.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to ([^;]+);/g)].filter((m) => /\banon\b/.test(m[2])).map((m) => m[1]).sort();
  assert.deepEqual(anon, ["campaign_cards", "campaign_cards_place", "event_sponsor_credits"]);
  assert.match(body, /revoke all on function public\.ad_campaign_problems\(uuid\) from public, anon, authenticated/);
  assert.match(body, /security definer set search_path = public/);
  // Credits: switch, published event, confirmed sponsor, public listing, offer names the event page.
  for (const rule of ["sponsor_flag('placements.event_meet_sponsors')", "e.published", "a.status in ('confirmed', 'delivered')", "business_is_public(b.id)", "= 'event_meet_sponsors'"])
    assert.ok(body.includes(rule), rule);
  assert.doesNotMatch(body.slice(body.indexOf("event_sponsor_credits")), /contact_(name|phone|email)/, "no contact fields in the credit");
  assert.match(undo, /^begin;/m);
  assert.match(undo, /drop function if exists public\.campaign_cards_place/);
  assert.match(undo, /drop function if exists public\.event_sponsor_credits/);
});

test("placements ask the database only while their own switch is on; errors mean no card", () => {
  const cardsFn = server.slice(server.indexOf("export async function placementCards"));
  assert.match(cardsFn, /if \(!\(await placementIsOn\(placement\)\)\) return \[\];/);
  assert.match(server, /if \(!\(await placementIsOn\("event_meet_sponsors"\)\)\) return \[\];/);
  assert.match(server, /error \|\| !Array\.isArray\(data\) \? \[\]/);
});

test("slots: collapsed when empty, labelled, no pop-ups, autoplay or sticky ads", () => {
  assert.match(slot, /if \(cards\.length === 0\) return null;/);
  assert.match(slot, /if \(list\.length === 0 && credits\.length === 0\) return null;/);
  assert.match(slot, /Workshop Sponsor · \{tierLabel/);
  const code = slot.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const bad of [/\bfixed\b/, /\bsticky\b/, /autoPlay|autoplay/, /<dialog|role="dialog"|useEffect|setTimeout|setInterval/]) assert.doesNotMatch(code, bad);
});

test("mounted only at the approved anchors", async () => {
  const used = await filesContaining(["src/app", "src/components"], /PlacementSlot|MeetTheSponsors/);
  assert.deepEqual(used, [
    "src/app/chapters/[region]/page.tsx", "src/app/chapters/page.tsx", "src/app/page.tsx", "src/app/workshops/[slug]/page.tsx",
    "src/components/QuickLook.tsx", "src/components/sponsors/PlacementSlot.tsx",
  ].filter((f) => f !== "src/components/QuickLook.tsx").sort());
  const home = await read("src/app/page.tsx");
  assert.match(home, /placementCards\("home_sponsor_spotlight", \{ limit: 1 \}\)/);
  assert.match(home, /\{spotlight\.length === 0 && \(\s*<div className="container-x py-5 sm:py-7">\s*<FlameAdSlot slot="HOME_AFTER_HERO" \/>/);
  const ql = await read("src/components/QuickLook.tsx");
  assert.ok(ql.indexOf("{afterSpotlight}") > ql.indexOf("FLAME PH Spotlight") && ql.indexOf("{afterSpotlight}") < ql.indexOf("Annual awards"), "right below the FLAME PH Spotlight");
  const ev = await read("src/app/workshops/[slug]/page.tsx");
  assert.ok(ev.indexOf("<MeetTheSponsors") > ev.indexOf("<EventSeat"), "after the details and the register box");
  // Never in sign-up, log in, registration or check-in screens.
  for (const dir of ["src/app/join", "src/app/login", "src/app/auth", "src/app/verify", "src/components/EventSeat.tsx"]) {
    const found = await filesContaining([dir], /PlacementSlot|MeetTheSponsors|placementCards/);
    assert.deepEqual(found, [], dir);
  }
});

test("the shell is untouched: header, menus, drawer, footer, layout and bottom bar", async () => {
  const changed = execSync("git diff --name-only origin/main -- src || git diff --name-only HEAD -- src", { cwd: new URL("..", import.meta.url) }).toString();
  const untracked = execSync("git ls-files --others --exclude-standard src", { cwd: new URL("..", import.meta.url) }).toString();
  // Later owner asks that change the shell on purpose are listed here, so this Phase 7 guard keeps watching the rest:
  // 14 Dec 2026 signed-in Home (alert strip under the header, Message button on member cards).
  // 16 Dec 2026 Facebook-style Home: one light theme (layout), menu button + Create in the phone header, new bottom tabs.
  const LATER_OWNER_ASKS = ["src/components/Header.tsx", "src/components/shell/AlertStrip.tsx", "src/components/shell/MemberCard.tsx",
    "src/app/layout.tsx", "src/components/shell/MemberTabsNav.tsx", "src/components/shell/TabIcon.tsx", "src/components/shell/HomeButton.tsx", "src/components/shell/HeaderPhoneButtons.tsx",
    // Owner ask 16 Dec 2026: Add to home screen + Copy link & share buttons in the phone menu (and the invite code it needs).
    "src/components/MobileMenuBody.tsx", "src/lib/mobile-menu.ts",
    // Owner ask 21 Dec 2026: a "+N points" pop-up and unlock card on member pages (only <PointsPop /> added to these two).
    "src/app/account/layout.tsx", "src/app/(member)/layout.tsx",
    // Owner ask 22 Dec 2026: easy add/replace profile photo, shrunk to JPEG for speed and the printable digital ID.
    "src/components/shell/AvatarPicker.tsx",
    // Owner ask 23 Dec 2026: unread counts stay current (header, phone menu and bottom bar follow live counts).
    "src/components/shell/LiveCount.tsx",
    // Owner ask 24 Dec 2026 (Phase 7 Step 11): "Open FLAME PH CHAT" on the Messages pages.
    "src/app/(member)/messages/layout.tsx"];
  const all = `${changed}\n${untracked}`.split("\n").filter((f) => !LATER_OWNER_ASKS.includes(f.trim())).join("\n");
  for (const f of ["src/app/layout.tsx", "src/components/Header.tsx", "src/components/Footer.tsx", "src/components/EcosystemFooter.tsx", "src/components/MobileMenu.tsx",
    "src/components/MobileMenuBody.tsx", "src/components/DesktopNav.tsx", "src/components/MemberNav.tsx", "src/components/MemberTabs.tsx", "src/components/AccountMenu.tsx", "src/components/shell/",
    "src/lib/mobile-menu.ts", "src/content/nav.json", "src/components/EcosystemFrontDoor.tsx", "src/components/FlameAdSlot.tsx", "src/app/directory/page.tsx"])
    assert.ok(!all.includes(f), `${f} changed`);
  assert.doesNotMatch(all.replace("src/app/admin/layout.tsx", ""), /members\/\[slug\]|BottomBar|bottom-bar|Footer|Header\.tsx|layout\.tsx/); // the admin menu layout is not the site shell
});
