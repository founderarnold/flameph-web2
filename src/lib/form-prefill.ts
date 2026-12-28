import "server-only";
import { getSession } from "@/lib/auth";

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
    track: { href: TRACK_HREF, label: "See my property requests" },
  };
}
