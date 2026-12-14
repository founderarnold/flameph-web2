// Phone alerts that are easy to notice (owner request, 14 Dec 2026): louder alerts on Android and iPhone, iPhone set-up
// steps, a "Send a test alert" button, admin alerts for new applications, and alerts to members about decisions on their
// own applications. Both new kinds of alert are behind switches that start OFF (test-only mode).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const load = async (p) => {
  const js = ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
};
const A = await load("src/lib/phone-alerts.ts");
const P = await load("src/lib/notification-prefs.ts");
const sql = await read("supabase/migrations/0053_phone_alerts.sql");
const undo = await read("supabase/rollback/0053_phone_alerts_undo.sql");
const server = await read("src/lib/alerts-server.ts");
const sw = await read("public/push-sw.js");

test("both switches start OFF, and anything odd is read as OFF", () => {
  assert.deepEqual(A.DEFAULT_ALERT_FLAGS, { staff: false, applicants: false });
  assert.deepEqual(A.alertFlags(null), { staff: false, applicants: false });
  assert.deepEqual(A.alertFlags({ staff: "yes", applicants: 1 }), { staff: false, applicants: false });
  assert.deepEqual(A.alertFlags({ staff: true, applicants: true, junk: 1 }), { staff: true, applicants: true });
  assert.match(sql, /values \('phone_alerts', '\{"staff": false, "applicants": false\}'::jsonb, false\)\s+on conflict \(key\) do nothing;/);
});

test("the alert sent to a phone is small, opens only flameph.org pages, and carries tag, urgency and the icon number", () => {
  const p = JSON.parse(A.pushPayload({ title: "x".repeat(300), body: "b".repeat(500), url: "https://evil.example/", tag: "partner-1 <x>", urgent: true, count: 5000 }));
  assert.equal(p.title.length, 120);
  assert.equal(p.body.length, 240);
  assert.equal(p.url, "/workspace/inbox");
  assert.equal(p.tag, "partner-1x");
  assert.equal(p.urgent, true);
  assert.equal(p.count, 999);
  assert.equal(A.safePath("//evil.example/a"), "/workspace/inbox");
  assert.equal(A.safePath("/admin/partners/abc"), "/admin/partners/abc");
  const plain = JSON.parse(A.pushPayload({ title: "Hi", body: "There", url: "/messages", count: 0 }));
  assert.deepEqual(plain, { title: "Hi", body: "There", url: "/messages" });
});

test("iPhone and iPad are recognised, so they get the Add to Home Screen steps", () => {
  assert.equal(A.isIOS("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)"), true);
  assert.equal(A.isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5), true);   // iPad desktop mode
  assert.equal(A.isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0), false);
  assert.equal(A.isIOS("Mozilla/5.0 (Linux; Android 15; Pixel 9)"), false);
});

test("the migration is additive, keeps row level security, and the undo keeps every notice", () => {
  const body = sql.replace(/--.*$/gm, "");
  assert.doesNotMatch(body, /\bdrop\s+(table|column)\b|\btruncate\b|\bdelete\s+from\b|\bupdate\s+public\./i);
  assert.doesNotMatch(body, /disable row level security|create policy|drop policy|grant /i);
  for (const c of ["applications_push", "applications_email", "staff_push", "staff_email"]) {
    assert.match(body, new RegExp(`add column if not exists ${c} boolean not null default ${P.DEFAULT_PREFS[c]};`));
  }
  assert.match(body, /'notice', 'record', 'workshop', 'application', 'staff'\)/);
  assert.doesNotMatch(undo, /delete from/i);
  assert.match(undo, /update public\.member_notifications set kind = 'notice' where kind in \('application', 'staff'\);/);
});

test("new choices in Settings: My applications for everyone, Admin alerts for the team only (no email copy by default)", () => {
  assert.equal(P.DEFAULT_PREFS.applications_push, true);
  assert.equal(P.DEFAULT_PREFS.staff_push, true);
  assert.equal(P.DEFAULT_PREFS.staff_email, false);
  assert.deepEqual(P.visibleNotifyKeys(false).includes("staff"), false);
  assert.deepEqual(P.visibleNotifyKeys(true).includes("staff"), true);
});

test("saving choices: members never overwrite team-only choices, and older databases still save", async () => {
  const a = await read("src/app/account/notification-actions.ts");
  assert.match(a, /const staff = isAdminRole\(roles\);/);
  assert.match(a, /staff \|\| !STAFF_ONLY_TYPES\.some/);
  assert.match(a, /if \(error && \/column\/i\.test\(error\.message\)\)/);
});

test("test-only mode: preview copies send nothing; OFF sends nothing new (applicants: a [TEST] copy to the admin)", () => {
  // Staff: preview -> nothing; switch off -> skipped; on -> each admin except the person who caused it.
  assert.match(server, /if \(!canMessageMembers\(\)\) \{ console\.info\(`\[alerts\] preview copy: admin alert/);
  assert.match(server, /if \(!\(await alertSwitches\(\)\)\.staff\) return "skipped";/);
  assert.match(server, /\(await staffIds\(\)\)\.filter\(\(id\) => id !== actorId\)/);
  assert.match(server, /\.in\("role", \["super_admin", "admin"\]\)/);
  // Applicants: on -> the member; off -> [TEST] copy to the admin who pressed, never the member.
  assert.match(server, /if \(\(await alertSwitches\(\)\)\.applicants\) \{ await notify\(userId, "applications", note\); return "sent"; \}/);
  assert.match(server, /await notify\(actorId, "applications", \{ title: `\[TEST\] \$\{note\.title\}`/);
  // Phone-only alert for partner notices: switch ON and the member's own choice ON.
  assert.match(server, /if \(!canMessageMembers\(\) \|\| !\(await alertSwitches\(\)\)\.applicants\) return false;/);
  assert.match(server, /if \(!mergePrefs\(row\)\.applications_push\) return false;/);
});

test("admins are alerted where the FLAME PH inbox already gets an email, and for sponsor applications and campaigns", async () => {
  const sites = {
    "src/app/api/submit/route.ts": 1, "src/app/partner-us/actions.ts": 1, "src/app/partner-us/offers/actions.ts": 1,
    "src/app/partner-us/complaints/actions.ts": 4, "src/app/partner-us/territories/actions.ts": 1, "src/app/account/privacy-actions.ts": 1,
    "src/app/account/actions.ts": 1, "src/app/get-involved/sponsor-event/actions.ts": 1, "src/app/account/campaigns/actions.ts": 1,
  };
  for (const [f, n] of Object.entries(sites)) {
    const src = await read(f);
    assert.equal((src.match(/alertStaff\(\{/g) ?? []).length, n, f);
    assert.match(src, /^import \{ alertStaff \} from "@\/lib\/alerts-server";$/m, f);
  }
});

test("members hear about decisions on their own applications", async () => {
  const admin = await read("src/app/admin/actions.ts");
  assert.match(admin, /if \(row\?\.user_id && \(patch\.approval === "approved" \|\| patch\.approval === "not_approved"\)\)/);
  assert.match(admin, /await alertApplicant\(String\(row\.user_id\)/);
  const sponsors = await read("src/app/admin/sponsors/actions.ts");
  assert.match(sponsors, /await alertApplicant\(String\(card\.owner_id\)/);
  assert.match(await read("src/lib/partner-server.ts"), /await pushApplicant\(userId,/);
  // The admin switches are saved by admins only, audited, and not public.
  assert.match(admin, /export async function savePhoneAlerts[\s\S]*?adminContext\(\["super_admin", "admin"\]\)[\s\S]*?is_public: false[\s\S]*?ctx\.audit\("phone_alert_switches"/);
});

test("the app worker makes alerts easy to notice and opens only flameph.org pages", async () => {
  assert.match(sw, /badge: "\/icons\/badge-96\.png"/);
  assert.match(sw, /vibrate: urgent \?/);
  assert.match(sw, /requireInteraction: urgent/);
  assert.match(sw, /if \(d\.tag\) \{ opts\.tag = d\.tag; opts\.renotify = true; \}/);
  assert.match(sw, /self\.navigator\.setAppBadge\(d\.count\)/);
  assert.match(sw, /if \(url\.origin !== self\.location\.origin\) return;\s+\/\/ only pages on flameph\.org are opened/);

  // Simulate a push.
  const listeners = {}; const shown = []; let badge = null;
  const self = {
    addEventListener: (t, f) => { listeners[t] = f; },
    registration: { showNotification: async (title, o) => shown.push([title, o]) },
    navigator: { setAppBadge: async (n) => { badge = n; } },
    location: { origin: "https://www.flameph.org" },
    clients: { matchAll: async () => [], openWindow: async () => null, claim: async () => {} },
    skipWaiting: async () => {},
  };
  new Function("self", "caches", "fetch", "Response", sw)(self, {}, async () => ({}), { error: () => null });
  let waited;
  listeners.push({ data: { json: () => JSON.parse(A.pushPayload({ title: "Partner application received", body: "Review it", url: "/admin/partners/1", tag: "partner-1", urgent: true, count: 3 })) }, waitUntil: (p) => { waited = p; } });
  await waited;
  assert.equal(shown[0][0], "Partner application received");
  assert.equal(shown[0][1].requireInteraction, true);
  assert.equal(shown[0][1].renotify, true);
  assert.equal(shown[0][1].tag, "partner-1");
  assert.deepEqual(shown[0][1].actions, [{ action: "open", title: "Open" }]);
  assert.equal(badge, 3);
  // A plain alert (no tag, not urgent) behaves as before: no stay-on-screen, no replacing.
  listeners.push({ data: { json: () => ({ title: "Your FLAME PH week", body: "5 opportunities" }) }, waitUntil: (p) => { waited = p; } });
  await waited;
  assert.equal(shown[1][1].requireInteraction, false);
  assert.equal(shown[1][1].tag, undefined);
});

test("phone alert set-up: iPhone steps, how to unblock, and a test button that only reaches your own devices", async () => {
  const t = await read("src/components/PushToggle.tsx");
  assert.match(t, /setState\(ios && !standalone \? "ios-install" : "unsupported"\)/);
  assert.match(t, /Add to Home Screen/);
  assert.match(t, /Allow Notifications/);
  assert.match(t, /Send a test alert/);
  const a = await read("src/app/account/alert-actions.ts");
  assert.match(a, /await sendPush\(user\.id, \{ \.\.\.sample/);
  assert.match(a, /if \(recent\.length >= 5\) return \{ sent: 0 \};/);
  for (const f of ["src/app/account/settings/page.tsx", "src/app/(member)/workspace/inbox/page.tsx", "src/app/admin/settings/page.tsx"]) {
    assert.match(await read(f), /<PushToggle userId=\{user\.id\} compact \/>/, f);
  }
});
