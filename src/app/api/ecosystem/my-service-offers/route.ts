import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { log, readSiteCall, switchOn, userForSub } from "@/lib/ecosystem-sso";
import { PACKAGE_COLS } from "@/lib/service-offers";

/**
 * "Fill in from your FLAME PH service offer" (NegosyoDepot service packages): the SELECTED service offers of ONE
 * member, for that member only, and only while they are an accredited service provider (partner_profiles status
 * 'accredited' with 'service_provider' among its categories).
 * Server-to-server only (POST, no CORS), signed with the calling site's own key, single use, at most 5 minutes old
 * (readSiteCall). The member is identified by the site's pairwise `sub`, which exists only after that member signed
 * in to the site with their FLAME PH account, so a site can never ask about anyone else.
 *   POST { client, token }   token purpose "service-share", claims { sub, jti }
 * Returns a fixed set of package fields and nothing else from the offer (no rates owed to FLAME PH, licence data,
 * past clients, review marks, notes or files).
 * Expired offers (valid_until in the past) are left out. Logged in ecosystem_access_log under the existing
 * 'business_share' purpose (the member's own business data, shared back to the member), so no migration is needed.
 * Read only: nothing on flameph.org changes. The sign-in flow itself is not touched.
 */
const FIELDS = ["service_offer.title", "service_offer.service_category", "service_offer.profession", "service_offer.service_mode",
  "service_offer.free_trial", "service_offer_packages"] as const;

type Offer = { id: string; title: string | null; service_category: string | null; profession: string | null; service_mode: string | null; free_trial: string | null; valid_until: string | null };
type Pkg = { id: string; offer_id: string; position: number; name: string; description: string | null; scope: string; exclusions: string | null; rate_basis: string;
  unit_label: string | null; normal_rate: number | string | null; member_rate: number | string; min_units: number; duration_days: number | null; milestones: unknown; acceptance_criteria: string | null };

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown) => { const n = typeof v === "string" ? Number(v) : v; return typeof n === "number" && Number.isFinite(n) ? n : null; };
const none = () => NextResponse.json({ offers: [] }, { headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "service-share");
  if (!call) return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  if (!(await switchOn(admin, "sso"))) return none();

  const userId = await userForSub(admin, call.client, String(call.claims.sub ?? ""));
  if (!userId) {
    await log(admin, call.client, null, "business_share", [], "refused", "service_offers unknown_member");
    return none();
  }
  const { data: partner } = await admin.from("partner_profiles").select("status, categories").eq("user_id", userId).maybeSingle();
  const accredited = partner?.status === "accredited" && Array.isArray(partner.categories) && partner.categories.includes("service_provider");
  if (!accredited) {
    await log(admin, call.client, userId, "business_share", [], "ok", "service_offers not_accredited");
    return none();
  }

  const today = new Date().toISOString().slice(0, 10);
  const { data: offerRows, error } = await admin.from("supplier_offers")
    .select("id, title, service_category, profession, service_mode, free_trial, valid_until")
    .eq("user_id", userId).eq("kind", "service").eq("status", "selected").order("decided_at", { ascending: false }).limit(10);
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
  const offers = ((offerRows ?? []) as Offer[]).filter((o) => !o.valid_until || o.valid_until >= today);
  if (!offers.length) {
    await log(admin, call.client, userId, "business_share", [], "ok", "service_offers 0");
    return none();
  }
  const { data: pkgRows, error: pkgError } = await admin.from("service_offer_packages").select(`offer_id, ${PACKAGE_COLS}`)
    .in("offer_id", offers.map((o) => o.id)).order("position", { ascending: true }).limit(150);
  if (pkgError) return NextResponse.json({ error: "server_error" }, { status: 500 });
  const pkgs = (pkgRows ?? []) as unknown as Pkg[];

  // Rebuilt field by field, so nothing beyond the allowed fields can ever leave even if the tables grow.
  const out = offers.map((o) => ({
    id: o.id,
    title: text(o.title, 150),
    category: text(o.service_category, 40),
    profession: text(o.profession, 150),
    serviceMode: text(o.service_mode, 10),
    freeTrial: text(o.free_trial, 20),
    packages: pkgs.filter((p) => p.offer_id === o.id).slice(0, 15).map((p) => ({
      id: p.id,
      name: text(p.name, 150),
      description: text(p.description, 1000),
      scope: text(p.scope, 2000),
      exclusions: text(p.exclusions, 1000),
      rateBasis: text(p.rate_basis, 10),
      unitLabel: text(p.unit_label, 60),
      normalRate: num(p.normal_rate),
      memberRate: num(p.member_rate),
      minUnits: num(p.min_units),
      durationDays: num(p.duration_days),
      milestones: (Array.isArray(p.milestones) ? p.milestones : []).slice(0, 8).map((m) => text((m as { title?: unknown })?.title, 200)).filter(Boolean),
      acceptanceCriteria: text(p.acceptance_criteria, 1500),
    })),
  })).filter((o) => o.packages.length);
  await log(admin, call.client, userId, "business_share", [...FIELDS], out.length ? "shown" : "ok", `service_offers ${out.length}`);
  return NextResponse.json({ offers: out }, { headers: { "Cache-Control": "no-store" } });
}
