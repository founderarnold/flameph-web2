import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { alertApplicant } from "@/lib/alerts-server";
import { sendEmail } from "@/lib/email";
import { propertyPath, type Property } from "@/lib/properties";
import { getPartner, isPropertyPartner, propertyByCode } from "@/lib/properties-server";
import { shortName } from "@/lib/property-referral";
import { membersWithCode, partnerRoleOf } from "@/lib/property-referral-server";
import { agentCode, sharerText } from "@/lib/real-estate-roles";
import { RE_PARTNER } from "@/lib/real-estate-partner";

/** `kind`: the partner whose listing it is, the Mapiles business page, or the team member who put it on the website. */
export type Answerer = { kind: "partner" | "business" | "team"; id: string; name: string; title: string };

/**
 * Who gets a question about a property in chat, best first (owner, 29 Dec 2026: buyers ask the poster directly):
 *   1. the approved partner who added it, or whose Mapiles agent code it carries
 *   2. the Mapiles business page chosen in the broker details
 *   3. the team member who put it on the website
 * A visitor who came through a partner's own link asks that partner first; askAboutProperty() puts them in front.
 */
export async function whoAnswers(db: SupabaseClient, p: Property): Promise<Answerer[]> {
  const [{ data: row }, partner] = await Promise.all([db.from("property_listings").select("created_by").eq("id", p.id).maybeSingle(), getPartner()]);
  const maker = (row?.created_by as string | null) ?? null, code = agentCode(p.facts?.source_ref);
  const owners = code ? await membersWithCode(db, code) : [];
  const makerRole = maker ? await partnerRoleOf(db, maker) : null;
  const ids = [...new Set([...(maker && makerRole ? [maker] : []), ...owners, ...(maker ? [maker] : [])])];
  const { data: people } = ids.length ? await db.from("profiles").select("id, full_name, status").in("id", ids) : { data: [] };
  const active = new Map(((people ?? []) as { id: string; full_name: string | null; status: string | null }[]).filter((x) => !x.status || x.status === "active").map((x) => [x.id, x.full_name]));
  const out: Answerer[] = [];
  for (const id of new Set([...(maker && makerRole ? [maker] : []), ...owners])) {
    if (!active.has(id) || !(await isPropertyPartner(db, id))) continue;
    const role = id === maker ? makerRole : await partnerRoleOf(db, id);
    out.push({ kind: "partner", id, name: shortName(active.get(id)), title: role ? sharerText({ kind: role.kind, title: role.title, agent: role.code, license: role.license }) : "Referral partner" });
  }
  if (partner.business_id) out.push({ kind: "business", id: partner.business_id, name: RE_PARTNER, title: "" });
  if (maker && active.has(maker) && !out.some((x) => x.id === maker)) out.push({ kind: "team", id: maker, name: shortName(active.get(maker)), title: "who posted this property" });
  return out;
}

/**
 * A question sent with the form, from someone without an account. The person agreed that the poster may see their name,
 * contact details and question. The office already has the form, so a problem here never stops the visitor.
 */
export async function tellPoster(db: SupabaseClient, code: string, referrer: string | null, q: Record<string, string>, actorId: string | null): Promise<void> {
  try {
    const p = await propertyByCode(code);
    const to = referrer ?? (p ? (await whoAnswers(db, p)).find((x) => x.kind !== "business")?.id : undefined);
    if (!p || !to || to === actorId) return;
    const { data } = await db.auth.admin.getUserById(to);
    if (data.user?.email) await sendEmail({
      to: data.user.email, replyTo: q.email, subject: `A question about ${p.code}, ${p.title}`,
      text: `${q.name} asked about ${p.title} (${p.code}):\n\n${q.question}\n\nAnswer by: ${q.preferred_contact}\nMobile: ${q.mobile}\nEmail: ${q.email}\n\nUse these details only to answer this question.\nhttps://www.flameph.org${propertyPath(p.code)}`,
    });
    await alertApplicant(to, { title: `A question about ${p.code}`, body: "Someone asked about this property. The question is in your email.", url: propertyPath(p.code), tag: `property-question-${p.code}` }, null);
  } catch (e) { console.error("[property question] poster not told:", e instanceof Error ? e.message : "unknown"); }
}
