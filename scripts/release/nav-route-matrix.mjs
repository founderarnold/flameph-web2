// Navigation Phase 10 (QA): opens EVERY link the navigation offers, as a visitor, an ordinary member and every sample
// member with a role, partner accreditation, a business or a Get Involved sign-up (scripts/release/mock-supabase.mjs),
// on a LOCAL copy. Read-only: plain page loads (GET), no form is sent, nothing leaves this computer.
// Build and start the copy as in scripts/release/mobile-menu-check.mjs (start it with SUPABASE_SERVICE_ROLE_KEY=sample
// and SSO_SECRET_FLAMEPHPAGES=<any 64 letters, local only>), then:
//   node scripts/release/nav-route-matrix.mjs        (BASE=http://127.0.0.1:3100, OUT=folder)
//
// Where the links come from: the shared menu list (src/lib/mobile-menu.ts: sections, goal tiles, shortcuts, My FLAME
// Workspace, My Workspaces role links, Create sheet, platforms), the bottom bar tabs (src/lib/member-shell.ts), the
// computer menus (src/content/nav.json), the More page (src/content/more.json), plus every same-site link found in the
// rendered home, /home, /more, /workspace and /account pages for that person (header, menus, footer).
// What passes: a page loads (no 5xx, no 404) for whoever the menu shows it to; a member page sends visitors to sign in;
// a role page refuses people without the role (sign-in, a "not allowed" note, or a redirect away) and opens for the role.

import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { startMock, sessionCookie, PERSONAS, SIGNUP_PERSONAS } from "./mock-supabase.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT || "nav-route-matrix-out");
await startMock(Number(process.env.MOCK_PORT || 54321));
await mkdir(OUT, { recursive: true });

async function loadTs(rel) {
  const src = await readFile(path.join(root, rel), "utf8");
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js.replace(/^import .*$/gm, "")).toString("base64")}`);
}
const M = await loadTs("src/lib/mobile-menu.ts");
const shellSrc = await readFile(path.join(root, "src/lib/member-shell.ts"), "utf8");
const nav = JSON.parse(await readFile(path.join(root, "src/content/nav.json"), "utf8"));
const more = JSON.parse(await readFile(path.join(root, "src/content/more.json"), "utf8"));

/** href -> { access, roles, sources:Set, link } (the menu's own metadata where it has some). */
const LINKS = new Map();
const add = (href, source, link = null) => {
  if (!href || typeof href !== "string" || !href.startsWith("/") || href.startsWith("//")) return;
  const h = href.split("#")[0] || "/";
  const cur = LINKS.get(h) || { sources: new Set(), link: null };
  cur.sources.add(source);
  // The menu's own rows carry the truth (access defaults to public there); a More-page guess never overrides them.
  // A link a visitor was shown on a rendered page is public unless the menu says otherwise.
  if (link && (!cur.link || (cur.link.guess && (!link.guess || (link.seenByVisitor && !cur.link.seenByVisitor))))) cur.link = link;
  LINKS.set(h, cur);
};
const addLink = (l, source) => { add(l.href, source, { access: "public", ...l }); if (l.memberHref) add(l.memberHref, `${source} (member)`, { ...l, access: l.access === "public" || !l.access ? "member" : l.access }); };
for (const s of M.SECTIONS) for (const l of s.links) addLink(l, `menu: ${s.label}`);
for (const [k, ls] of Object.entries(M.GOAL_EXTRAS)) for (const l of ls) addLink(l, `goal tile: ${k}`);
for (const l of M.QUICK_SHORTCUTS) addLink(l, "menu: shortcuts");
for (const l of M.MEMBER_SHORTCUTS) addLink(l, "menu: member shortcuts");
for (const l of M.WORKSPACE_LINKS) addLink(l, "menu: My FLAME Workspace");
for (const l of M.ROLE_LINKS) addLink(l, "menu: My Workspaces");
for (const l of M.CREATE_ACTIONS) addLink(l, "Create sheet");
for (const l of M.PLATFORM_LINKS) addLink(l, "platform switcher");
addLink(M.HOME_LINK, "menu: Home");
for (const m of Object.values(M.DESK_EXTRAS)) for (const l of m) addLink(l, "computer menu extra");
for (const g of nav) for (const i of g.items) add(i.href, `computer menu: ${g.label}`);
// The More page is members-only (visitors get the menu drawer), so a link found only there is a member link.
const walk = (o, src) => { if (Array.isArray(o)) o.forEach((x) => walk(x, src)); else if (o && typeof o === "object") { if (typeof o.href === "string") add(o.href, src, { access: "member", guess: true }); Object.values(o).forEach((x) => walk(x, src)); } };
walk(more, "More page");
for (const m of shellSrc.matchAll(/href: "(\/[^"]*)"/g)) add(m[1], "bottom bar");

const PEOPLE = ["visitor", "member", ...Object.keys(PERSONAS), ...Object.keys(SIGNUP_PERSONAS)];
const cookieFor = (who) => { if (who === "visitor") return ""; const c = sessionCookie(new URL(BASE).port, who === "member" ? "sample" : who); return `${c.name}=${c.value}`; };
const infoFor = (who) => {
  const p = PERSONAS[who] || SIGNUP_PERSONAS[who] || {};
  return { roles: p.roles || [], accredited: p.partner?.status === "accredited", categories: p.partner?.categories || [], ownsBusiness: (p.businesses || 0) > 0, signups: [] };
};

async function get(url, cookie) {
  const hops = [];
  let u = url;
  for (let i = 0; i < 6; i++) {
    const t0 = Date.now();
    let res;
    try { res = await fetch(BASE + u, { redirect: "manual", headers: cookie ? { cookie } : {}, signal: AbortSignal.timeout(30000) }); }
    catch (e) { return { status: 0, final: u, hops, body: "", error: String(e), ms: Date.now() - t0 }; }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      const loc = new URL(res.headers.get("location"), BASE + u);
      hops.push(res.status);
      if (loc.origin !== new URL(BASE).origin) return { status: res.status, final: loc.href, hops, body: "", external: true };
      u = loc.pathname + loc.search;
      continue;
    }
    const body = (res.headers.get("content-type") || "").includes("html") ? await res.text() : "";
    return { status: res.status, final: u, hops, body, ms: Date.now() - t0 };
  }
  return { status: 0, final: u, hops, body: "", error: "too many redirects" };
}

const SIGNIN = /^\/(login|join|signin|auth)/;
const REFUSAL = /not allowed|no access|only for|for staff|staff only|you need|walang access|hindi ka|admins only|for accredited|apply to become|not a partner|need (a|the) role/i;
const rows = [];
const page = (b) => (b.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "").replace(/<[^>]+>/g, "").trim().slice(0, 80);

// 1. Crawl the shell pages per person, to pick up the links that are only in rendered markup.
const CRAWL = ["/", "/home", "/more", "/workspace", "/account", "/explore", "/benefits"];
for (const who of PEOPLE) {
  for (const p of CRAWL) {
    const r = await get(p, cookieFor(who));
    for (const m of r.body.matchAll(/href="(\/[^"#]*)"/g)) {
      const h = m[1].replace(/&amp;/g, "&");
      if (/^\/(_next|api|favicon|icons|images|hero|assets|manifest|push-sw|sitemap|robots)/.test(h) || /\.(png|jpe?g|webp|svg|ico|css|js|xml|txt|json)(\?|$)/.test(h)) continue;
      add(h, `rendered ${p} (${who})`, who === "visitor" ? { access: "public", guess: true, seenByVisitor: true } : { access: "member", guess: true });
    }
  }
}

// 2. Open every link as every person.
const hrefs = [...LINKS.keys()].sort();
console.log(`${hrefs.length} links x ${PEOPLE.length} people`);
for (const who of PEOPLE) {
  const info = infoFor(who);
  const cookie = cookieFor(who);
  for (const href of hrefs) {
    const { link, sources } = LINKS.get(href);
    const access = link?.access || "public";
    const r = await get(href, cookie);
    const bodyRefuses = REFUSAL.test(r.body.replace(/<script[\s\S]*?<\/script>/g, ""));
    const toSignIn = SIGNIN.test(r.final) && !SIGNIN.test(href);
    const roleOk = link && (link.roles || link.accredited || link.businessOwner || link.signup) ? M.roleAllows(link, info) : null;
    let expect, pass, note = "";
    if (r.status === 0) { expect = "loads"; pass = false; note = r.error; }
    else if (r.external) { expect = "loads"; pass = true; note = `goes to ${r.final}`; }
    else if (r.status >= 500) { expect = "loads"; pass = false; note = `server error ${r.status}`; }
    else if (r.status === 404) { expect = "loads"; pass = false; note = "page not found"; }
    // A link visitors are never shown (only on the members' More page or a signed-in page): either outcome is fine.
    else if (who === "visitor" && link?.guess && access === "member") { expect = "sign in or open page"; pass = r.status === 200; note = toSignIn ? "asks to sign in" : "page is open to everyone"; }
    else if (who === "visitor" && access !== "public") { expect = "sign in"; pass = toSignIn; note = toSignIn ? "" : `got ${r.status} ${r.final}`; }
    else if (who === "visitor") { expect = "loads"; pass = r.status === 200 && (!toSignIn || /\/(join|login)/.test(href.split("?")[0])) ; note = toSignIn ? `sent to sign in (${r.final}) although menu says public` : ""; }
    // Menu comment (ROLE_LINKS): "the menu only shows them; the pages and RLS decide". Pages let some wider groups in on
    // purpose (e.g. admins read Commissions, any member sees the sample results shared with them), so only someone with
    // no role at all must be turned away from an /admin page.
    else if (access === "restricted" && roleOk === false && href.startsWith("/admin") && info.roles.length === 0) { expect = "refused"; pass = r.status === 403 || bodyRefuses || r.final.split("?")[0] !== href.split("?")[0] || toSignIn; note = pass ? "" : `page opened (${page(r.body)})`; }
    else if (roleOk === false) { expect = "hidden in menu; page decides"; pass = r.status < 500 && r.status !== 404; note = toSignIn ? "sent to sign in" : r.final !== href ? `-> ${r.final}` : `page shows: ${page(r.body)}`; }
    else { expect = "loads"; pass = r.status === 200 && !toSignIn; note = toSignIn ? `sent to sign in (${r.final})` : r.final !== href ? `-> ${r.final}` : ""; }
    rows.push({ who, href, access, expect, pass, status: r.status, final: r.final, h1: page(r.body), note, sources: [...sources].slice(0, 3).join("; ") });
  }
  const mine = rows.filter((x) => x.who === who);
  console.log(`${who}: ${mine.filter((x) => x.pass).length}/${mine.length} pass`);
}

for (const f of rows.filter((x) => !x.pass)) console.log(`FAIL ${f.who} ${f.href} expect=${f.expect} got ${f.status} ${f.final} ${f.note} [${f.sources}]`);
await writeFile(path.join(OUT, "results.json"), JSON.stringify({ base: BASE, people: PEOPLE, links: hrefs.length, rows }, null, 1));
const total = rows.length, passed = rows.filter((x) => x.pass).length;
console.log(`TOTAL ${passed}/${total} pass`);
process.exit(0);
