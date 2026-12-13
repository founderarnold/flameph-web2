// Phase 13: a tiny stand-in for Supabase, so the member screens of a LOCAL copy of flameph.org can be opened as a
// signed-in sample member without touching the live database or anyone's password.
// Every table answers with no rows, except the sample member's own profile; unread messages answer 3, so the
// Messages count is visible. Used by scripts/release/member-shell.mjs. Never point the live site at this.

import http from "node:http";

export const SAMPLE_USER = {
  id: "00000000-0000-4000-8000-00000000a113", aud: "authenticated", role: "authenticated", email: "sample.member@example.test",
  email_confirmed_at: "2026-10-01T00:00:00Z", created_at: "2026-10-01T00:00:00Z", app_metadata: { provider: "email" }, user_metadata: { full_name: "Sample Member" },
};
export const SAMPLE_PROFILE = {
  id: SAMPLE_USER.id, full_name: "Sample Member", member_code: "FLM-SAMPLE", status: "active", tier: "free", member_type: "business",
  created_at: "2026-10-01T00:00:00Z", onboarded_at: "2026-10-01T00:00:00Z", province: "Metro Manila", city: "Quezon City", region: "NCR",
  consent_privacy: true, consent_marketing: false, hide_from_suggestions: true, closed_at: null, avatar_url: null, business_name: "Sample Store",
  // Phase 4: a photo (served below) and a confirmed email, so the menu shows the full account card.
  avatar_path: "avatars/sample-member.svg", email_verified_at: "2026-10-01T00:00:00Z",
};
const PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#1d4ed8"/><circle cx="48" cy="38" r="18" fill="#fde68a"/><rect x="18" y="62" width="60" height="34" rx="17" fill="#fde68a"/></svg>`;
export const UNREAD = 3;
// Mobile menu Phase 4: a second sample member with no profile row (no name, no photo), and an ended sign-in.
export const BARE_USER = { ...SAMPLE_USER, id: "00000000-0000-4000-8000-00000000b114", email: "new.member@example.test", user_metadata: {} };
const ENDED_SUB = "00000000-0000-4000-8000-0000000e0ded";

/**
 * My Workspaces (mobile menu Phase 5): sample members who hold approved roles, partner accreditation or a business,
 * so a local copy can be checked for who sees which dashboard and who is turned away. Only this stand-in knows them.
 * roles = roles table rows; partner = partner_profiles row; businesses = how many businesses they own.
 */
export const PERSONAS = {
  founder: { roles: ["super_admin"] },
  admin: { roles: ["admin"] },
  editor: { roles: ["editor"] },
  chapter_leader: { roles: ["chapter_leader"] },
  coordinator: { roles: ["chapter_coordinator"] },
  reviewer: { roles: ["national_reviewer"] },
  finance: { roles: ["finance"] },
  tester: { roles: ["chapter_tester"] },
  supplier: { partner: { status: "accredited", categories: ["supplier"] } },
  maker: { partner: { status: "accredited", categories: ["toll_manufacturer"] } },
  applicant: { partner: { status: "submitted", categories: ["supplier", "toll_manufacturer"] } },
  brand: { businesses: 1 },
  multi: { roles: ["chapter_leader", "finance", "chapter_tester"], partner: { status: "accredited", categories: ["supplier", "toll_manufacturer"] }, businesses: 2 },
};
/**
 * Role dashboards (1 Dec 2026): sample members who SIGNED UP through a Get Involved form (no role). signups = their own
 * rows in the form inbox (submissions), as the service-role read returns them. Kept apart from PERSONAS so the Phase 5
 * check keeps its exact list. "brand_hub": a business owner who also signed up as a hub operator.
 */
export const SIGNUP_PERSONAS = {
  hub: { signups: [{ type: "fulfillment-waitlist", status: "new", data: { role: "Fulfillment hub operator (I have space, staff or riders)", business: "Sample Bodega", space_type: "Bodega or stock room", city: "Pasig" } }] },
  volunteer: { signups: [{ type: "professional-services", status: "contacted", approval: "approved", data: { service: "Bookkeeping", work_setup: "Remote / online", city: "Quezon City" } }] },
  // Approved / Not approved (0044): one approved and one not approved sign-up, so both wordings show.
  speaker: { signups: [{ type: "resource-speaker", status: "done", approval: "approved", approval_at: "2026-11-30T03:00:00Z", data: { topics: "Food costing and pricing for carinderias", format: "Either", city: "Makati" } },
    { type: "speaker-mentor-waitlist", status: "done", approval: "not_approved", approval_at: "2026-11-30T03:05:00Z", data: { role: "Both", topics: "Online selling" } }] },
  affiliate: { signups: [{ type: "affiliate", status: "new", data: { channels: "Facebook and TikTok", city: "Cebu City" } }] },
  brand_hub: { businesses: 1, signups: [{ type: "fulfillment", status: "new", data: { business: "Sample Foods", capability: "Pack and deliver in Pampanga" } }] },
};
const personaId = (k) => `00000000-0000-4000-8000-${Buffer.from(k).toString("hex").padStart(12, "0").slice(-12)}`;
const EVERYONE = { ...PERSONAS, ...SIGNUP_PERSONAS };
const PERSONA_BY_ID = Object.fromEntries(Object.entries(EVERYONE).map(([k, v]) => [personaId(k), { key: k, ...v }]));
const personaUser = (k) => ({ ...SAMPLE_USER, id: personaId(k), email: `${k}@example.test`, user_metadata: { full_name: `Sample ${k}` } });
const MOD_LEVEL = (roles) => (roles.includes("super_admin") ? 3 : roles.includes("admin") ? 2 : roles.includes("chapter_leader") ? 1 : 0);

const b64url = (s) => Buffer.from(s).toString("base64url");
const jwt = (payload) => `${b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64url(JSON.stringify(payload))}.sig`;

/**
 * The @supabase/ssr session cookie for the sample member (cookie name sb-<first label of host>-auth-token).
 * kind "bare": the member with no profile row. kind "ended": a sign-in that ended (token expired, refresh refused).
 */
export function sessionCookie(port, kind = "sample") {
  const ended = kind === "ended";
  const user = kind === "bare" ? BARE_USER : ended ? { ...SAMPLE_USER, id: ENDED_SUB } : EVERYONE[kind] ? personaUser(kind) : SAMPLE_USER;
  const exp = Math.floor(Date.now() / 1000) + (ended ? -3600 : 24 * 3600);
  const session = { access_token: jwt({ sub: user.id, role: "authenticated", aud: "authenticated", exp, email: user.email }), refresh_token: ended ? "ended-refresh" : "sample-refresh", token_type: "bearer", expires_in: 86400, expires_at: exp, user };
  return { name: "sb-127-auth-token", value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`, url: `http://127.0.0.1:${port}` };
}

/** Every call the local copy makes to this stand-in (Phase 9 counts the database calls per page). Clear it with CALLS.length = 0. */
export const CALLS = [];

export function startMock(port) {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    CALLS.push({ method: req.method, path: u.pathname, query: u.search, at: Date.now() });
    const send = (code, body, headers = {}) => { res.writeHead(code, { "content-type": "application/json", ...headers }); res.end(body === undefined ? "" : JSON.stringify(body)); };
    let raw = ""; req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const sub = (() => { try { return JSON.parse(Buffer.from((req.headers.authorization || "").split(".")[1] || "", "base64url").toString()).sub; } catch { return null; } })();
      if (u.pathname === "/auth/v1/user") {
        if (sub === ENDED_SUB) return send(403, { code: 403, error_code: "session_expired", msg: "Session expired" });
        if (PERSONA_BY_ID[sub]) return send(200, personaUser(PERSONA_BY_ID[sub].key));
        return send(200, sub === BARE_USER.id ? BARE_USER : SAMPLE_USER);
      }
      if (u.pathname === "/auth/v1/token" && raw.includes("ended-refresh")) return send(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
      if (u.pathname.startsWith("/auth/v1/")) return send(200, {});
      if (u.pathname.startsWith("/rest/v1/rpc/")) {
        const fn = u.pathname.slice("/rest/v1/rpc/".length);
        if (fn === "unread_direct_messages") return send(200, UNREAD);
        const me = PERSONA_BY_ID[sub];
        if (fn === "mod_level") return send(200, MOD_LEVEL(me?.roles ?? []));
        if (fn === "has_staff_role" || fn === "is_staff") return send(200, !!me?.roles?.length);
        return send(200, null);
      }
      if (u.pathname.startsWith("/rest/v1/")) {
        const table = u.pathname.slice("/rest/v1/".length);
        const single = (req.headers.accept || "").includes("vnd.pgrst.object");
        // The persona a query is about: a user_id / owner_id filter (the service-role client has no user), else the signed-in one.
        const about = PERSONA_BY_ID[(u.searchParams.get("user_id") || u.searchParams.get("owner_id") || "").replace(/^eq\./, "")] ?? PERSONA_BY_ID[sub];
        // Profiles: the member's own row; the server-key read (no signed-in user, Phase 9) names the member with id=eq.<id>.
        const pid = (u.searchParams.get("id") || "").replace(/^eq\./, "") || sub;
        const rows = table === "profiles" && pid !== BARE_USER.id ? [PERSONA_BY_ID[pid] ? { ...SAMPLE_PROFILE, id: pid, full_name: `Sample ${PERSONA_BY_ID[pid].key}` } : SAMPLE_PROFILE]
          : table === "roles" && about ? (about.roles ?? []).filter((r) => !u.searchParams.get("role") || u.searchParams.get("role") === `eq.${r}`).map((role) => ({ role, user_id: personaId(about.key), chapter_id: null }))
          : table === "partner_profiles" && about?.partner && u.searchParams.get("user_id") ? [{ ...about.partner, user_id: personaId(about.key), legal_name: "Sample Partner Inc." }]
          : table === "businesses" && about?.businesses && u.searchParams.get("owner_id") ? Array.from({ length: about.businesses }, (_, i) => ({ id: `b${i}` }))
          : table === "submissions" && about?.signups && /^eq\./.test(u.searchParams.get("user_id") || "")
            ? about.signups.map((x, i) => ({ id: `s-${about.key}-${i}`, created_at: `2026-11-2${i}T02:00:00Z`, approval: "pending", ...x }))
          // Admin > Form inbox (no user filter): every sample sign-up, plus one ordinary contact message (gets no decision).
          : table === "submissions" && !u.searchParams.has("user_id") && req.method === "GET"
            ? [...Object.entries(SIGNUP_PERSONAS).flatMap(([k, v]) => v.signups.map((x, i) => ({ id: `s-${k}-${i}`, name: `Sample ${k}`, email: `${k}@example.test`, notes: null, created_at: `2026-11-2${i}T02:00:00Z`, approval: "pending", approval_at: null, ...x }))),
              { id: "s-contact-0", type: "contact", name: "Sample visitor", email: "visitor@example.test", status: "new", approval: "pending", approval_at: null, notes: null, data: { message: "Hello" }, created_at: "2026-11-29T02:00:00Z" }]
              .filter((r) => !u.searchParams.get("approval") || u.searchParams.get("approval") === `eq.${r.approval}`)
          : [];
        const range = { "content-range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" };
        if (req.method === "HEAD") return send(200, undefined, range);
        if (req.method !== "GET") return send(201, single ? {} : []);
        if (single) return rows.length ? send(200, rows[0], range) : send(406, { code: "PGRST116", message: "no rows", details: "", hint: null });
        return send(200, rows, range);
      }
      if (u.pathname.endsWith("/avatars/sample-member.svg")) { res.writeHead(200, { "content-type": "image/svg+xml" }); return res.end(PHOTO); }
      if (u.pathname.startsWith("/storage/")) return send(404, { error: "not found" });
      return send(404, {});
    });
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok(server)));
}
