// Phase 10A: safer shared sign-in (one-time tickets bound to the browser, per-site keys, logout everywhere) and the
// cross-site badge (consent 3), enforced in the database, logged, behind an off switch.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const compile = (src) => toUrl(ts.transpileModule(src.replace(/^import "server-only";$/m, ""), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);

const MKT_KEY = "m".repeat(40), ND_KEY = "n".repeat(40), OLD_KEY = "o".repeat(40), MP_KEY = "p".repeat(40);
process.env.SSO_SECRET = OLD_KEY;
process.env.SSO_SECRET_MARKETPLACEPH = MKT_KEY;
process.env.SSO_SECRET_NEGOSYODEPOT = ND_KEY;
process.env.SSO_SECRET_MANAGERSPIZZA = MP_KEY;

const hub = await import(compile(await read("src/lib/sso.ts")));
const sql = await read("supabase/migrations/0025_ecosystem_sso_badges.sql");
const route = (p) => read(`src/app/${p}`);

// The other two sites' code, when their repositories sit next to this one (they do in the build container).
const sibling = (repo, p) => new URL(`../../founderarnold/${repo}/${p}`, import.meta.url);
const haveSites = existsSync(sibling("marketplaceph", "lib/flame-sso.ts")) && existsSync(sibling("negosyodepot", "lib/sso.ts"));
const site = async (repo, p) => import(compile(await readFile(sibling(repo, p), "utf8")));

test("0025 only adds, and every new table is closed to browsers (RLS on, visitors and members revoked)", () => {
  assert.doesNotMatch(sql, /drop table|drop column|truncate|alter table public\.(profiles|settings|member_consents) /i);
  const tables = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(tables, ["sso_codes", "ecosystem_links", "member_signouts", "ecosystem_request_nonces", "ecosystem_access_log"]);
  for (const t of tables) {
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), t);
    assert.match(sql, new RegExp(`revoke all on public\\.${t} from anon, authenticated`), t);
  }
  // Members may only READ their own links and their own audit rows; nobody can write the log through the API.
  assert.match(sql, /ecosystem_access_log_read on public\.ecosystem_access_log for select to authenticated using \(user_id = auth\.uid\(\) or public\.is_admin\(\)\)/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*ecosystem_access_log/);
  assert.doesNotMatch(sql, /create policy[^;]*for (insert|update|delete|all)/);
});

test("the badge function is the only way out: service role only, fixed fields, every rule checked, logged in the same step", () => {
  assert.match(sql, /revoke all on function public\.ecosystem_badges\(text, uuid\[\]\) from public, anon, authenticated;\ngrant execute on function public\.ecosystem_badges\(text, uuid\[\]\) to service_role;/);
  assert.match(sql, /returns table \(sub uuid, shown boolean, verified boolean, badge_level text, counted int, categories jsonb, member_since text\)/);
  const fn = sql.slice(sql.indexOf("create or replace function public.ecosystem_badges"), sql.indexOf("revoke all on function public.ecosystem_badges"));
  for (const rule of ["switch_off", "not_active", "consent_off", "records_consent_off", "under_3_months", "no_counted_records"]) assert.match(fn, new RegExp(`'${rule}'`), rule);
  assert.match(fn, /has_consent\(l\.user_id, 'ecosystem_badge'\)/);
  assert.match(fn, /interval '3 months'/);
  assert.match(fn, /e\.client = p_client and e\.sub = any/); // only members linked to the calling site
  assert.match(fn, /> 50 then raise exception 'too_many'/);
  assert.equal((fn.match(/perform public\.ecosystem_log/g) ?? []).length, 2); // shown and hidden are both logged
  // Never amounts, messages, documents or contact details.
  assert.doesNotMatch(fn, /amount|message|document|phone|email|mobile|address/i);
  // Badges start OFF; shared sign-in stays ON.
  assert.match(sql, /jsonb_build_object\('badges', false, 'sso', true\), false/);
  // Same badge thresholds as the site.
  assert.match(sql, /n >= 40 then 'Platinum' when n >= 15 then 'Gold' when n >= 5 then 'Silver' when n >= 1 then 'Bronze'/);
});

test("per-site keys: each site's own key, and the old shared key only until it is set", () => {
  const body = Buffer.from(JSON.stringify({ iss: "marketplaceph", aud: "flameph", typ: "badges", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 60, jti: "x".repeat(20) })).toString("base64url");
  const sign = (key, purpose) => `v1.${body}.${require_hmac(key, `${purpose}.${body}`)}`;
  assert.ok(hub.verifySiteMessage("marketplaceph", "badges", sign(MKT_KEY, "badges")));
  assert.equal(hub.verifySiteMessage("marketplaceph", "badges", sign(OLD_KEY, "badges")), null, "old shared key no longer works once the site has its own");
  assert.equal(hub.verifySiteMessage("marketplaceph", "badges", sign(ND_KEY, "badges")), null, "NegosyoDepot's key can't pass as MarketplacePH");
  assert.equal(hub.verifySiteMessage("marketplaceph", "sso-token", sign(MKT_KEY, "badges")), null, "a message for one purpose can't be used for another");
  assert.ok(hub.isV2("marketplaceph") && hub.isV2("negosyodepot") && !hub.isV2("flamepos"));
});

test("Manager's Pizza uses one-time tickets (v2) only; the old token sign-in is off", async () => {
  assert.ok(hub.isV2("managerspizza"), "Manager's Pizza uses tickets");
  assert.ok(!hub.acceptsV1("managerspizza"), "old token-in-the-address sign-in refused (owner GO 6 Dec 2026)");
  assert.equal(hub.CLIENTS.managerspizza.v1Changeover, undefined);
  assert.equal(hub.CLIENTS.managerspizza.badges, false, "no badge notices to a site without badges");
  const authorize = await route("sso/authorize/route.ts");
  // Old-style request (no state, no nonce) from a changeover site: old path. Any state or nonce: full v2 rules.
  assert.match(authorize, /const v2 = isV2\(client\) && !\(acceptsV1\(client\) && !state && !nonce\);/);
  const lib = await read("src/lib/ecosystem-sso.ts");
  assert.match(lib, /V2_CLIENTS\.filter\(\(c\) => CLIENTS\[c\]\.badges !== false\)/);
  // A site's tickets and signed calls use its own key: Manager's Pizza's key can't pass as MarketplacePH.
  const now = Math.floor(Date.now() / 1000);
  const body = Buffer.from(JSON.stringify({ iss: "managerspizza", aud: "flameph", typ: "sso-token", iat: now, exp: now + 60, jti: "m".repeat(20) })).toString("base64url");
  const t = `v1.${body}.${require_hmac(MP_KEY, `sso-token.${body}`)}`;
  assert.ok(hub.verifySiteMessage("managerspizza", "sso-token", t));
  assert.equal(hub.verifySiteMessage("marketplaceph", "sso-token", t), null);
});

import { createHmac } from "node:crypto";
function require_hmac(key, data) { return createHmac("sha256", key).update(data).digest("base64url"); }

test("sign-in to a site: the hub needs state + nonce, gives only a one-time ticket, and swaps it server-to-server", async () => {
  const authorize = await route("sso/authorize/route.ts");
  assert.match(authorize, /if \(v2 && \(!validNonce\(state\) \|\| !validNonce\(nonce\)\)\) return new NextResponse\("Missing sign-in check", \{ status: 400 \}\)/);
  assert.match(authorize, /issueTicket\(admin!, \{ client, direction: "to_site", userId: user\.id, nonce: nonce! \}\)/);
  assert.match(authorize, /callback\.searchParams\.set\("error", "sso_off"\)/);
  const token = await route("api/sso/token/route.ts");
  assert.match(token, /readSiteCall\(admin, req, "sso-token"\)/);
  assert.match(token, /consumeTicket\(admin, claims\.code, client, "to_site"\)/);
  assert.match(token, /nonce: ticket\.nonce/);
  // Sites also get what the member told FLAME PH in the welcome steps (type, industries, province, stage; never the
  // city), so NegosyoDepot doesn't ask again. Logged like name and email.
  assert.match(token, /admin\.from\("profiles"\)\.select\("member_type, industries, province, business_stage"\)\.eq\("id", ticket\.user_id\)\.maybeSingle\(\)/);
  assert.match(token, /member_type: \(profile\?\.member_type as string \| undefined\) \?\? null/);
  assert.match(token, /industries: Array\.isArray\(profile\?\.industries\) \? \(profile\.industries as string\[\]\)\.slice\(0, 10\) : \[\]/);
  assert.match(token, /province: \(profile\?\.province as string \| undefined\) \|\| null, business_stage:/);
  assert.doesNotMatch(token, /select\([^)]*city|\bcity:/);
  assert.match(token, /"sign_in", \["name", "email", "member_type", "industries", "province", "business_stage"\], "ok"/);
  const lib = await read("src/lib/ecosystem-sso.ts");
  // Single use: one statement that only matches an unused, unexpired ticket; the second use finds nothing.
  assert.match(lib, /\.is\("used_at", null\)\.gt\("expires_at", new Date\(\)\.toISOString\(\)\)\s*\.select/);
  assert.match(lib, /export const TICKET_SECONDS = 60;/);
  // Replay guard on every signed call, and at most 5 minutes old.
  assert.match(lib, /from\("ecosystem_request_nonces"\)\.insert\(\{ client, jti: c\.jti \}\)/);
  assert.match(lib, /> 300\) return null/);
});

test("sign-in to the hub from a site needs the same browser on both sides (no login CSRF)", async () => {
  const step1 = await route("sso/establish/route.ts");
  assert.match(step1, /res\.cookies\.set\(EST_COOKIE, h/);
  assert.match(step1, /\/auth\/flame\/push\/confirm/);
  assert.match(step1, /acceptsV1\(c\) && token && verifyToken/); // the old token door is closed for Phase 10A sites
  // acceptsV1: only sites that are not on v2, or are still moving to it (Manager's Pizza), take old tokens.
  assert.ok(!hub.acceptsV1("marketplaceph") && !hub.acceptsV1("negosyodepot"));
  assert.ok(hub.acceptsV1("flamepos") && hub.acceptsV1("flamephpages"));
  const finish = await route("sso/establish/finish/route.ts");
  assert.match(finish, /!same\(cookie, h\)/);
  assert.match(finish, /same\(peek\.browser_hash, sha256\(proof\)\)/);
  assert.match(finish, /consumeTicket\(admin, code, peek\.client, "to_hub"\)/);
  assert.match(await read("src/lib/ecosystem-sso.ts"), /EST_COOKIE = "__Host-flame_est"/);
});

test("logout everywhere: signed single-use logout, global sign-out, sites re-check every 5 minutes", async () => {
  const logout = await route("sso/logout/route.ts");
  assert.match(logout, /verifySiteCall\(admin, client, "logout", sp\.get\("t"\) \?\? ""\)/);
  assert.match(logout, /recordSignout\(admin!, user\.id\)/);
  assert.match(logout, /signOut\(\{ scope: "global" \}\)/);
  assert.match(await route("auth/logout/route.ts"), /recordSignout\(admin, user\.id\)[\s\S]*signOut\(\{ scope: "global" \}\)/);
  const lib = await read("src/lib/ecosystem-sso.ts");
  assert.match(lib, /SESSION_CHECK_SECONDS = 300/);
  assert.match(lib, /signed_out_at as string\)\.getTime\(\) \/ 1000 > since\) return \{ active: false, reason: "signed_out" \}/);
  assert.match(lib, /if \(!\(await switchOn\(admin, "sso"\)\)\) return \{ active: false, reason: "switch_off" \}/);
});

test("badge API: signed, rate limited, at most 50, rebuilt field by field; no CORS", async () => {
  const api = await route("api/ecosystem/badges/route.ts");
  assert.match(api, /readSiteCall\(admin, req, "badges"\)/);
  assert.match(api, /checkRateLimit\(req, "ecosystem_api"/);
  assert.match(api, /subs\.length > 50/);
  assert.match(api, /\{ sub: r\.sub, shown: true, verified: !!r\.verified, level: badgeLabel\(r\.badge_level\), counted: r\.counted \?\? 0, categories: r\.categories \?\? \{\}, memberSince: r\.member_since,\s*accredited: r\.accredited === true, partnerRoles: r\.accredited === true \? \(r\.partner_roles \?\? \[\]\)\.filter\(\(x\) => PARTNER_ROLES\.has\(x\)\) : \[\] \}/);
  assert.doesNotMatch(api, /Access-Control-Allow|export async function GET/);
});

test("withdrawing consent 3 tells the sites at once; the promise is 15 minutes, the real worst case 10", async () => {
  assert.match(await read("src/app/account/consent-actions.ts"), /changed\.includes\("ecosystem_badge"\) && !choices\.ecosystem_badge[\s\S]*notifySites\(admin, user\.id, "consent_off_notice"\)/);
  assert.match(await read("src/lib/ecosystem-sso.ts"), /BADGE_CACHE_SECONDS = 600/);
  assert.match(await read("src/lib/policy.ts"), /removes my badge from those sites within 15 minutes/);
  assert.match(await read("src/lib/policy.ts"), /sa loob ng 15 minuto/);
  assert.match(await read("src/app/legal/privacy/page.tsx"), /within 15 minutes/);
});

test("off switches on Admin > Settings: not public, audited, badges-off tells the sites", async () => {
  const a = await read("src/app/admin/actions.ts");
  assert.match(a, /upsert\(\{ key: "ecosystem", value, is_public: false/);
  assert.match(a, /ctx\.audit\("ecosystem_switches"/);
  assert.match(a, /notifySites\(ctx\.db, null, "switch_change"\)/);
});

test("the flameph.org badge waits 1 month (Terms section 11)", async () => {
  const p = await read("src/components/listing/BusinessProfile.tsx");
  assert.match(p, /rpc\("badge_age_ok", \{ uid: b\.owner_id, p_months: 1 \}\)/);
  assert.match(p, /rep\.counted > 0 && oldEnough/);
});

test("hub notices and site calls verify across the three codebases, and only with the right key", { skip: !haveSites && "site repositories not next to this one" }, async () => {
  const m = await site("marketplaceph", "lib/flame-sso.ts");
  const n = await site("negosyodepot", "lib/sso.ts");
  // Site -> hub.
  for (const [lib, client] of [[m, "marketplaceph"], [n, "negosyodepot"]]) {
    const t = lib.signSiteCall("badges", { subs: [] });
    const c = hub.verifySiteMessage(client, "badges", t);
    assert.ok(c && typeof c.jti === "string" && c.jti.length >= 16, client);
    assert.equal(hub.verifySiteMessage(client === "marketplaceph" ? "negosyodepot" : "marketplaceph", "badges", t), null, `${client} can't pass as the other site`);
  }
  // Hub -> site.
  const notice = hub.signHubMessage("marketplaceph", "hub-notice", { what: "badge-drop", sub: "*" });
  assert.equal(m.verifyHubMessage("hub-notice", notice)?.what, "badge-drop");
  assert.equal(n.verifyHubMessage("hub-notice", notice), null, "a MarketplacePH notice is refused by NegosyoDepot");
  assert.equal(m.verifyHubMessage("sso-token", notice), null);
  // Browser binding: the state must match the cookie, and the nonce the hub returns must match too.
  assert.deepEqual(m.checkState("STATE.NONCE", "STATE"), { nonce: "NONCE" });
  assert.equal(m.checkState("STATE.NONCE", "ATTACKER"), null);
  assert.equal(m.checkState(undefined, "STATE"), null);
  assert.equal(n.checkState("A.B", "X"), null);
  assert.ok(m.nonceMatches("NONCE", "NONCE") && !m.nonceMatches("NONCE", "OTHER"));
  // Link cookie can't be edited.
  const link = m.signLink({ sub: "s", uid: "u", since: 1, chk: 1 });
  assert.equal(m.readLink(link)?.sub, "s");
  assert.equal(m.readLink(link.replace(/^[^.]+/, Buffer.from(JSON.stringify({ sub: "other", uid: "u", since: 1, chk: 1 })).toString("base64url"))), null);
  // NegosyoDepot sessions: 7 days, carry the FLAME PH code, can't be stretched by a refresh, old 30-day ones refused.
  const now = Math.floor(Date.now() / 1000);
  const s = n.signSession({ email: "a@example.test", sub: "sub-1", since: now, chk: now });
  const r = n.readSession(s);
  assert.equal(r.sub, "sub-1");
  assert.ok(r.exp - now <= 7 * 86400 && r.exp - now > 7 * 86400 - 5);
  const refreshed = n.readSession(n.signSession({ ...r, chk: now }, now + 100));
  assert.ok(refreshed.exp <= now + 100);
  const oldBody = Buffer.from(JSON.stringify({ iss: "negosyodepot", aud: "negosyodepot-session", email: "a@example.test", iat: now, exp: now + 86400 })).toString("base64url");
  assert.equal(n.readSession(`v1.${oldBody}.${require_hmac(ND_KEY, oldBody)}`), null);
});

test("the sites keep tickets out of logs and send the browser check", { skip: !haveSites && "site repositories not next to this one" }, async () => {
  const txt = (repo, p) => readFile(sibling(repo, p), "utf8");
  for (const [repo, start] of [["marketplaceph", "app/auth/flame/start/route.ts"], ["negosyodepot", "app/auth/flame/start/route.ts"]]) {
    const s = await txt(repo, start);
    assert.match(s, /&state=\$\{state\}&nonce=\$\{nonce\}/, repo);
    assert.match(s, /AUTH_COOKIE, `\$\{state\}\.\$\{nonce\}`/, repo);
    const cb = await txt(repo, "app/auth/flame/route.ts");
    assert.match(cb, /checkState\(/, repo);
    assert.match(cb, /nonceMatches\(/, repo);
    assert.doesNotMatch(cb, /verifyToken|verifyHubToken/, repo);
  }
  assert.match(await txt("marketplaceph", "proxy.ts"), /\/api\/sso\/status/);
  assert.match(await txt("negosyodepot", "app/api/me/route.ts"), /\/api\/sso\/status/);
  assert.match(await txt("marketplaceph", "lib/flame-badge.ts"), /expire: 600/);
  assert.match(await txt("negosyodepot", "app/api/me/route.ts"), /revalidate: 300/);
  for (const f of ["components/auth/login-form.tsx", "components/auth/facebook-button.tsx", "components/auth/auth-modal.tsx"]) {
    assert.doesNotMatch(await txt("marketplaceph", f), /\/sso\/authorize/, f); // always through /auth/flame/start now
  }
});

test("sign-in steps wait long enough for the hub (a 4-second limit wasted tickets live); page checks stay short", { skip: !haveSites && "site repositories not next to this one" }, async () => {
  const txt = (repo, p) => readFile(sibling(repo, p), "utf8");
  for (const [repo, lib] of [["marketplaceph", "lib/flame-sso.ts"], ["negosyodepot", "lib/sso.ts"]]) {
    assert.match(await txt(repo, lib), /claims: Record<string, unknown>, waitMs = 10000\)[\s\S]*AbortSignal\.timeout\(waitMs\)/, repo);
    assert.match(await txt(repo, "app/auth/flame/route.ts"), /hubCall<Who>\("\/api\/sso\/token", "sso-token", \{ code \}\)/, repo);
  }
  assert.match(await txt("marketplaceph", "proxy.ts"), /since: link\.since \}, 4000\)/);
  assert.match(await txt("negosyodepot", "app/api/me/route.ts"), /since: session\.since \}, 4000\)/);
  // The hub answers the swap faster: the independent lookups run together.
  assert.match(await route("api/sso/token/route.ts"), /await Promise\.all\(\[\s*switchOn\(admin, "sso"\),\s*admin\.auth\.admin\.getUserById\(ticket\.user_id\),\s*linkSub\(admin, client, ticket\.user_id\),\s*admin\.from\("profiles"\)\.select\("member_type, industries, province, business_stage"\)\.eq\("id", ticket\.user_id\)\.maybeSingle\(\),\s*\]\)/);
});

const haveMP = existsSync(sibling("managerspizza", "lib/flame-core.ts"));
test("Manager's Pizza site: one-time tickets with the browser check, its own key, logout everywhere", { skip: !haveMP && "managerspizza repository not next to this one" }, async () => {
  const mp = await site("managerspizza", "lib/flame-core.ts");
  // Site -> hub, signed with the site's own key (SSO_SECRET_MANAGERSPIZZA, the same name on both sides).
  const t = mp.signSiteCall("sso-token", { code: "c".repeat(43) });
  assert.ok(hub.verifySiteMessage("managerspizza", "sso-token", t));
  assert.equal(hub.verifySiteMessage("marketplaceph", "sso-token", t), null);
  assert.equal(hub.verifySiteMessage("managerspizza", "logout", t), null, "a call for one purpose can't be used for another");
  // Browser binding and the link cookie.
  assert.deepEqual(mp.checkState("STATE.NONCE", "STATE"), { nonce: "NONCE" });
  assert.equal(mp.checkState("STATE.NONCE", "ATTACKER"), null);
  const link = mp.signLink({ sub: "s", uid: "u", since: 1, chk: 1 });
  assert.equal(mp.readLink(link)?.sub, "s");
  assert.equal(mp.readLink(link.replace(/^[^.]+/, Buffer.from(JSON.stringify({ sub: "x", uid: "u", since: 1, chk: 1 })).toString("base64url"))), null);
  // Return addresses stay on Manager's Pizza.
  assert.equal(mp.safePath("//evil.example/x"), "/");
  assert.equal(mp.sitePath("https://evil.example/x", "https://www.managerspizza.com"), "/");
  assert.equal(mp.sitePath("https://managerspizza.com/shop?a=1", "https://www.managerspizza.com"), "/shop?a=1");
  const txt = (p) => readFile(sibling("managerspizza", p), "utf8");
  const start = await txt("app/auth/flame/start/route.ts");
  assert.match(start, /&state=\$\{state\}&nonce=\$\{nonce\}/);
  assert.match(start, /AUTH_COOKIE, `\$\{state\}\.\$\{nonce\}`/);
  const cb = await txt("app/auth/flame/route.ts");
  assert.match(cb, /checkState\(/);
  assert.match(cb, /nonceMatches\(/);
  assert.match(cb, /hubCall<Who>\("\/api\/sso\/token", "sso-token", \{ code \}\)/);
  assert.doesNotMatch(cb, /verifyToken/, "no token in the address any more");
  assert.match(await txt("app/auth/flame/push/route.ts"), /\/api\/sso\/establish-ticket/);
  assert.match(await txt("app/auth/flame/push/confirm/route.ts"), /\/sso\/establish\/finish/);
  // No page links straight to the hub any more: always through /auth/flame/start.
  for (const f of ["middleware.ts", "app/login/page.tsx", "app/register/page.tsx", "components/auth/FlameButton.tsx"])
    assert.doesNotMatch(await txt(f), /\/sso\/authorize/, f);
  const mw = await txt("middleware.ts");
  assert.match(mw, /\/api\/sso\/status/);
  assert.match(mw, /since: link\.since \}, 4000\)/);
  const out = await txt("app/actions/auth.ts");
  assert.match(out, /hubCall\("\/api\/sso\/logout", "sso-logout"/);
  assert.match(out, /signSiteCall\("logout", \{\}\)/);
  assert.equal(typeof mp.signToken, "undefined", "the old token signer is gone");
});

test("preview-only: a site's preview address is accepted only on a Vercel Preview of FLAME PH", () => {
  const live = hub.CLIENTS.negosyodepot;
  const set = { SSO_PREVIEW_ORIGIN_NEGOSYODEPOT: "https://negosyodepot-git-x-founderarnold.vercel.app/path" };
  // This test run (and Production) keeps the live addresses.
  assert.equal(live.callback, "https://www.negosyodepot.com/auth/flame");
  assert.equal(hub.allowedReturn("negosyodepot", "https://negosyodepot-git-x-founderarnold.vercel.app/"), null);
  for (const env of [set, { ...set, VERCEL_ENV: "production" }, { ...set, VERCEL_ENV: "development" }]) {
    assert.deepEqual(hub.previewClients(hub.CLIENTS, env), hub.CLIENTS, JSON.stringify(env));
  }
  const p = hub.previewClients(hub.CLIENTS, { ...set, VERCEL_ENV: "preview" });
  assert.equal(p.negosyodepot.callback, "https://negosyodepot-git-x-founderarnold.vercel.app/auth/flame");
  assert.deepEqual(p.negosyodepot.origins, ["https://negosyodepot-git-x-founderarnold.vercel.app"], "only the preview, not the live site");
  assert.equal(p.negosyodepot.secretEnv, live.secretEnv, "same key setting");
  assert.deepEqual(p.marketplaceph, hub.CLIENTS.marketplaceph, "other sites unchanged");
  for (const bad of ["http://x.vercel.app", "https://u:p@x.vercel.app", "nonsense"]) {
    assert.deepEqual(hub.previewClients(hub.CLIENTS, { VERCEL_ENV: "preview", SSO_PREVIEW_ORIGIN_NEGOSYODEPOT: bad }).negosyodepot, live, bad);
  }
});
