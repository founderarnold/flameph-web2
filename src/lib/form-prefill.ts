import "server-only";
import { getSession } from "@/lib/auth";
import { nextStep, requestStatus, type NextStep, type RequestStatus } from "@/lib/property-requests";
import { REAL_ESTATE_ADMIN_SECTIONS } from "@/lib/real-estate-admin";

const TRACK_HREF = "/account/property-requests";

export type MemberForm = { prefill?: Record<string, string>; track?: { href: string; label: string }; loginHref?: string };

/**
 * For the real estate forms: what a signed-in member already told us (so they do not type it again), and where to
 * follow the request after sending. A visitor gets `loginHref`, because only forms sent while logged in can be followed. `place` adds the member's own town, for forms about the person and not a property.
 */
export async function memberForm(path: string, place = false): Promise<MemberForm> {
  const { supabase, user } = await getSession();
  if (!user || !supabase) return { loginHref: `/login?next=${encodeURIComponent(path)}` };
  const { data } = await supabase.from("profiles").select("full_name, mobile, city, province").eq("id", user.id).maybeSingle();
  const known: [string, unknown][] = [["name", data?.full_name], ["email", user.email], ["mobile", data?.mobile]];
  if (place) known.push(["city", data?.city], ["province", data?.province]);
  return {
    prefill: Object.fromEntries(known.filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== "")),
    track: { href: TRACK_HREF, label: place ? "Follow my application" : "Follow my request" },
  };
}

export type MyApplication = { reference: string; sent: string; status: RequestStatus; next: NextStep };
/** The member's newest application of this kind, so its form can say where it is instead of asking again. Null when there is none. */
export async function myApplication(section: "referrals" | "careers"): Promise<MyApplication | null> {
  const { supabase, user } = await getSession();
  if (!user || !supabase) return null;
  const { data } = await supabase.from(REAL_ESTATE_ADMIN_SECTIONS[section].table).select("reference_number, status, application, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1);
  const r = data?.[0] as { reference_number: string; status: string; application: Record<string, unknown> | null; created_at: string } | undefined;
  return r ? { reference: r.reference_number, sent: r.created_at, status: requestStatus(section, r.status, r.application), next: nextStep(section, r.status) } : null;
}
