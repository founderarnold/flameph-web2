// Workshop Pilot Phase 5: Sponsor an Event page, applications, offers and kiosks.
// The database rules are tested on a local copy with supabase/tests/0049-database-tests.sql and
// supabase/tests/sponsor-kiosk-parallel-tests.sh; this file checks the app side and the migration's safety rules.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = async (p) => (await readFile(new URL(`../${p}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");
const load = async (p) => {
  const js = ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
};
const S = await load("src/lib/sponsors.ts");
const sql = await read("supabase/migrations/0049_sponsor_applications.sql");
const undo = await read("supabase/rollback/0049_sponsor_applications_undo.sql");
const page = await read("src/app/get-involved/sponsor-event/page.tsx");

test("switch off: Sponsor an Event is exactly the old page (same template, same form, same address)", async () => {
  assert.match(page, /if \(!flags\.sponsor_onboarding\) return <InvolvedTemplate page=\{page\} \/>;/);
  assert.match(page, /meta\(page\.title, page\.description, "\/get-involved\/sponsor-event"\)/);
  for (const f of ["src/app/get-involved/workshop-partner/page.tsx", "src/app/workshops/[slug]/page.tsx"]) {
    // The new links on Workshop Partner and the event page appear only with the switch on.
    assert.match(await read(f), /sponsorsOpen &&/, f);
  }
});

test("the sponsor copy and the three calls to action from the guide are on the page", () => {
  for (const t of ["Ipakilala ang negosyo mo. Suportahan ang mga negosyante sa inyong lugar.", "Meet customers in person.", "Stay visible after the event.",
    "Make it easy to follow up.", "Start with one city.", "Find an event to sponsor", "Apply for this event", "Notify me when an event opens in my area"]) {
    assert.ok(page.includes(t), t);
  }
});

test("the form asks only for promotion, contribution, needs and contact; business details come from the saved listing", () => {
  const names = [...page.matchAll(/name="([a-z_]+)"/g)].map((m) => m[1]).concat([...page.matchAll(/\["(needs_[a-z]+)"/g)].map((m) => m[1]));
  const allowed = new Set(["request_key", "kind", "event_id", "city", "business_id", "tier", "promo_item", "promo_url", "contribution", "contribution_note",
    "needs_booth", "needs_sampling", "needs_selling", "needs_power", "contact_name", "contact_phone", "contact_email"]);
  for (const n of names) assert.ok(allowed.has(n), `unexpected field ${n}`);
  assert.ok(!names.includes("id"), "no field named id (pressed-button rule)");
  assert.doesNotMatch(page, /type="file"|name="(logo|image)/i, "no logo upload: nothing public before approval");
});

test("steps and words", () => {
  assert.deepEqual([...S.SPONSOR_STEPS], ["applied", "under_review", "offer_sent", "confirmed", "delivered"]);
  for (const s of ["declined", "cancelled", "withdrawn"]) { assert.equal(S.stepIndex(s), -1); assert.ok(S.SPONSOR_STATUS[s]); }
  assert.equal(S.sponsorErrorKey('ERROR: offer_not_accepted'), "offer_not_accepted");
  assert.equal(S.sponsorErrorKey("P0001: kiosk_needs_event"), "kiosk_needs_event");
  assert.equal(S.sponsorErrorKey("something odd"), "bad_input");
  assert.match(S.SPONSOR_MONEY_NOTICE, /No payment is made on this website/);
});

test("offer helpers: pesos, links and exact placements with dates", () => {
  assert.equal(S.centavosFromText("₱2,500"), 250000);
  assert.equal(S.centavosFromText("2500.5"), 250050);
  assert.equal(S.centavosFromText(""), null);
  assert.ok(Number.isNaN(S.centavosFromText("2,5oo")));
  assert.equal(S.peso(250050), "₱2,500.50");
  assert.equal(S.safeHttps("http://x.test"), undefined);
  assert.equal(S.safeHttps(""), null);
  assert.equal(S.safeHttps("https://shop.x.test/a"), "https://shop.x.test/a");
  const f = { channel_0: "facebook", what_0: "1 post", starts_0: "2027-01-10", ends_0: "2027-01-05", channel_1: "bogus", what_1: "x", channel_2: "kiosk", what_2: "" };
  assert.deepEqual(S.deliverablesFromForm((k) => f[k] ?? ""), [{ channel: "facebook", what: "1 post", starts: "2027-01-10", ends: "2027-01-10" }]);
  assert.deepEqual(S.readDeliverables([{ placement: "event_meet_sponsors" }, 3, null]), [{ channel: "event_meet_sponsors", what: "", starts: null, ends: null }]);
  assert.equal(S.applyHref({ event: "e1" }), "/get-involved/sponsor-event?event=e1#apply");
});

test("migration 0049 is additive and safe", () => {
  assert.doesNotMatch(sql, /\b(create|alter|drop)\s+table\b/i, "no table created, altered or dropped");
  assert.doesNotMatch(sql, /\b(truncate|drop\s+column|drop\s+policy)\b/i);
  assert.equal((sql.match(/\bdelete from\b/gi) ?? []).length, 1, "the only delete is removing one free kiosk");
  assert.match(sql, /if k\.application_id is not null then raise exception 'kiosk_given'/);
  for (const m of sql.matchAll(/create or replace function public\.(\w+)\([\s\S]*?\$\$;/g)) {
    if (m[1] === "sponsor_offers_freeze") continue;
    assert.match(m[0], /security definer set search_path = public/, `${m[1]} pins search_path`);
  }
  const anon = [...sql.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to ([^;]+);/g)].filter((m) => m[2].includes("anon")).map((m) => m[1]);
  assert.deepEqual(anon, ["sponsor_open_events"], "visitors may call only the event cards");
  assert.match(sql, /sponsor_area_watchers\(text\) to service_role;/);
  const cards = sql.slice(sql.indexOf("function public.sponsor_open_events"), sql.indexOf("$$;", sql.indexOf("function public.sponsor_open_events")));
  assert.doesNotMatch(cards.split("language sql")[0], /contact|email|phone|applicant|business/, "event cards have no names or contacts");
  assert.match(sql, /public\.sponsor_flag\('sponsor_onboarding'\)/, "event cards empty while the switch is off");
  assert.match(sql, /order by version desc limit 1;\n  if o\.id is null or o\.accepted_at is null/, "final approval uses only the newest offer, and only if accepted");
  assert.match(sql, /for update skip locked/, "kiosk given under a lock");
  assert.match(sql, /create trigger sponsor_offers_freeze before update on public\.sponsor_offers/);
  assert.doesNotMatch(undo, /\bdelete from\b|drop table/i, "undo keeps every row");
  assert.match(undo, /create or replace function public\.sponsor_confirm/, "undo restores the 0046 versions");
});

test("notices are test-only unless switched on, and preview copies never message anyone", async () => {
  const n = await read("src/lib/sponsor-notices.ts");
  const body = n.slice(n.indexOf("async function deliver"));
  assert.ok(body.indexOf("canMessageMembers()") < body.indexOf("liveNotices()"), "preview check first");
  assert.match(body, /\[TEST\]/);
  assert.match(await read("src/lib/sponsor-flags.ts"), /notices: false/);
});

test("staff actions use the staff member's own sign-in; final approval is admins only; no payment code", async () => {
  const a = await read("src/app/admin/sponsors/actions.ts");
  assert.doesNotMatch(a, /ctx\.db\.rpc/, "never the server key for sponsor decisions");
  assert.match(a, /export async function confirmSponsor[\s\S]*?adminContext\(\["super_admin", "admin"\]\)/);
  for (const f of ["src/app/admin/sponsors/actions.ts", "src/app/get-involved/sponsor-event/actions.ts", "src/app/get-involved/sponsor-event/page.tsx"]) {
    assert.doesNotMatch(await read(f), /paymongo|checkout|createPayment/i, f);
  }
});
