import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { propertyCaptions, propertyPath, type Property } from "@/lib/properties";
import { getPartner, isPropertyPartner } from "@/lib/properties-server";
import { partnerTag, withReferrer } from "@/lib/property-referral";
import { isAccreditedSeller, partnerRoleOf } from "@/lib/property-referral-server";
import { SHARE_ORIGIN } from "@/lib/real-estate-share-meta";
import { agentCode, captionNote } from "@/lib/real-estate-roles";

/**
 * How this member shares a property: an approved partner's own code (0084) and captions with the labels the owner asked
 * for. Accredited: their Mapiles agent code. Affiliate marketer: their own code and the last 4 digits of the property's agent.
 * `canStore`: may add it to a MarketplacePH storefront (admins and accredited sales members).
 */
export async function propertyShare(db: SupabaseClient | null, userId: string | null | undefined, p: Property) {
  const partner = await getPartner(), source = agentCode(p.facts?.source_ref);
  const canCopy = db && userId ? await isPropertyPartner(db, userId) : false, canStore = canCopy && db && userId ? await isAccreditedSeller(db, userId) : false;
  const [{ data: me }, role] = canCopy && db && userId
    ? await Promise.all([db.from("profiles").select("member_code").eq("id", userId).maybeSingle(), partnerRoleOf(db, userId)]) : [{ data: null }, null];
  const tag = canCopy ? partnerTag(role, me?.member_code, source) : null;
  const sharer = role && { kind: role.kind, title: role.title, agent: role.kind === "affiliate" ? source ?? role.code : role.code, license: role.license };
  return { partner, source, canCopy, canStore, tag, captions: propertyCaptions(p, (lang) => captionNote(partner, lang, sharer)) };
}

/** What "Share to my FLAME PH story" starts with: the caption, the link with its code, and one picture with the license. */
export async function propertyStory(db: SupabaseClient | null, userId: string, p: Property, lang: string | undefined, from: string | null) {
  const { tag, captions } = await propertyShare(db, userId, p), by = tag ?? from;
  const text = (captions.find((c) => c.lang === lang) ?? captions[0]).text;
  return { body: `${text}\n\n${SHARE_ORIGIN}${withReferrer(propertyPath(p.code), by)}`, photo: `${propertyPath(p.code)}/story-picture` };
}
