import { NextResponse } from "next/server";
import { alertApplicant, alertStaff } from "@/lib/alerts-server";
import { BUYER_CONSENT, BUYER_FIELDS, BUYER_KEEP_DAYS, FILLED_BY, paymentKey } from "@/lib/buyer-form";
import { ageOn } from "@/lib/buyer-screening";
import { buyersReady, lockAnswers } from "@/lib/buyers-server";
import { sendEmail } from "@/lib/email";
import { cleanForm } from "@/lib/form-clean";
import { PROPERTY_CODE, manilaToday } from "@/lib/properties";
import { isPropertyPartner, propertyByCode } from "@/lib/properties-server";
import { firstName, shortName } from "@/lib/property-referral";
import { findReferrer, partnerRoleOf, recordReferral } from "@/lib/property-referral-server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { RE_PARTNER } from "@/lib/real-estate-partner";
import { agentCode } from "@/lib/real-estate-roles";
import { clientIpHash } from "@/lib/request";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { verifyTurnstile } from "@/lib/turnstile";

const say = (error: string, status = 400, headers?: HeadersInit) => NextResponse.json({ error }, { status, headers });

/**
 * The buyer details form (0085). The request itself (name, contact, property) is saved like every property request, so it
 * gets a reference number, a status and the partner's referral. Everything else is encrypted, and no email carries it.
 */
export async function POST(req: Request) {
  let body: { data?: Record<string, unknown>; context?: Record<string, unknown> };
  try { body = await req.json(); } catch { return say("Invalid request"); }
  const raw = body.data;
  if (!raw || typeof raw !== "object") return say("Invalid request");
  if (typeof raw.website === "string" && raw.website.trim()) return NextResponse.json({ ok: true });
  const bot = await verifyTurnstile(req, body.context?.turnstileToken, "public_form");
  if (!bot.ok) return say(bot.error ?? "Please try again.", bot.status);
  if (raw.consent !== "yes") return say("Please agree to the Privacy Notice to continue.");
  const checked = cleanForm(BUYER_FIELDS.map((f) => (f.name === "share_ok" ? { ...f, label: "your permission to see these details" } : f)), raw);
  if (!checked.ok) return say(checked.error);
  const a = checked.clean, age = ageOn(a.birth_date, manilaToday());
  if (age === null || age < 18) return say("The buyer must be at least 18. Please check the date of birth.");

  const db = createAdminClient();
  if (!db || !(await buyersReady(db))) return say("This form opens soon. Nothing was saved.", 503);
  const limit = await checkRateLimit(req, "public_form");
  if (!limit) return say("Forms are temporarily unavailable.", 503);
  if (!limit.allowed) return say("Too many submissions. Please try again later.", 429, retryAfterHeaders(limit.retryAfter));

  const supabase = await createClient();
  const me = supabase ? (await supabase.auth.getUser()).data.user?.id ?? null : null;
  const byPartner = a.filled_by === FILLED_BY[1];
  if (byPartner && (!me || !(await isPropertyPartner(db, me)))) return say("Only an approved partner who is logged in can fill this in for a buyer. If you are the buyer, choose \"I am the buyer\".", 403);
  // Who will read it: the partner filling it in, or the approved partner whose link the buyer opened.
  const from = byPartner ? null : await findReferrer(db, body.context?.by);
  let partner: { id: string; name: string; tag: string; agent: string | null } | null = from && from.id !== me ? { id: from.id, name: from.name, tag: from.code, agent: from.agent } : null;
  if (byPartner && me) {
    const [{ data: p }, role] = await Promise.all([db.from("profiles").select("full_name, member_code").eq("id", me).maybeSingle(), partnerRoleOf(db, me)]);
    partner = { id: me, name: shortName(p?.full_name), tag: p?.member_code ?? "", agent: role?.code ?? null };
  }
  const property = PROPERTY_CODE.test(String(body.context?.property ?? "")) ? await propertyByCode(String(body.context?.property)) : null;
  const locked = lockAnswers(a);
  if (!locked) return say("This form opens soon. Nothing was saved.", 503);

  const buyer = byPartner ? null : me, agent = agentCode(property?.facts?.source_ref) ?? partner?.agent ?? null;
  const { data: saved, error } = await db.from("submissions").insert({
    type: "real-estate-property", name: a.name, email: a.email, mobile: a.mobile, user_id: buyer, ip_hash: await clientIpHash(),
    data: { request_kind: "find", handled_by: RE_PARTNER, ...(property ? { property: property.code } : {}), transaction_type: "Buy", financing: a.payment, province: a.province, city: a.city, buyer_details: "Sent. Open them in Buyer details.",
      ...(partner ? { referred_by: `${partner.name} (${partner.tag})` } : {}), ...(agent ? { mapiles_agent_code: agent } : {}) },
  }).select("id").single();
  if (error) return say("Could not save. Please try again.", 500);
  const { data: request } = await db.from("property_inquiries").select("id, reference_number").eq("submission_id", saved.id).maybeSingle();
  const { data: row, error: failed } = request ? await db.from("property_buyers").insert({
    inquiry_id: request.id, partner_id: partner?.id ?? null, buyer_id: buyer, property_code: property?.code ?? null, payment: paymentKey(a.payment),
    filled_by: byPartner ? "partner" : "buyer", ...locked, consent_version: BUYER_CONSENT,
  }).select("id").single() : { data: null, error: { message: "no request" } };
  if (failed || !request || !row) {
    // Never leave a request that says details were sent when they were not.
    if (request) await db.from("property_inquiries").delete().eq("id", request.id);
    await db.from("submissions").delete().eq("id", saved.id);
    console.error("[buyer details] not saved:", failed?.message);
    return say("Could not save. Please try again.", 500);
  }
  if (partner) {
    await recordReferral(db, { referrer: partner.id, source: byPartner ? "form" : "link", inquiry: request.id, property: property?.code, clientName: a.name });
    if (!byPartner) await alertApplicant(partner.id, { title: `${firstName(a.name)} sent you buyer details`, body: "Open them to see which way of paying may fit.", url: `/account/buyers/${row.id}`, tag: `buyer-${row.id}` }, null);
  }
  await alertStaff({ title: "New buyer details", body: `Reference ${request.reference_number}.`, url: "/admin/real-estate/buyers", tag: `buyer-${row.id}` }, me);
  await sendEmail({
    to: a.email, subject: `We received your buyer details (${request.reference_number})`,
    text: `Hi ${a.name},\n\n${byPartner ? `${partner?.name ?? "A FLAME PH partner"} filled in a buyer details form with you, and said that you agreed.` : "We received the buyer details you sent."} ${partner ? `${partner.name}, ` : ""}Mapiles Realty Corporate H and FLAME PH can see them, only to help you find a way to pay for a property.\n\nReference number: ${request.reference_number}\n\nThis is not a loan approval or a reservation. The details are deleted after ${BUYER_KEEP_DAYS} days. To have them deleted sooner, or if you did not agree to this, reply to this email with the reference number.\n\nSalamat,\nFLAME PH`,
    replyTo: "flameph.org@gmail.com",
  });
  return NextResponse.json({ ok: true, reference: request.reference_number });
}
