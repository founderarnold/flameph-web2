import { NextResponse } from "next/server";
import { alertStaff } from "@/lib/alerts-server";
import { FORMS, MULTI_SEPARATOR } from "@/lib/forms";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { sendEmail, NOTIFY_TO, PARTNER_CC, REAL_ESTATE_NOTIFY_TO } from "@/lib/email";
import { clientIpHash } from "@/lib/request";
import { verifyTurnstile } from "@/lib/turnstile";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { REAL_ESTATE_REFERENCE_TABLES } from "@/lib/real-estate-admin";
import { PROPERTY_CODE } from "@/lib/properties";
import { findReferrer, partnerRoleOf, recordReferral } from "@/lib/property-referral-server";
import { propertyByCode } from "@/lib/properties-server";
import { agentCode } from "@/lib/real-estate-roles";
import { shortName } from "@/lib/property-referral";
import { RE_PARTNER } from "@/lib/real-estate-partner";
import { refreshMemberShell } from "@/lib/member-shell-cache";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export async function POST(req: Request) {
  let body: { type?: string; data?: Record<string, unknown>; context?: Record<string, unknown> };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }

  const def = body.type ? FORMS[body.type] : undefined;
  if (!def || !body.data) return NextResponse.json({ error: "Unknown form" }, { status: 400 });
  const raw = body.data;

  // Honeypot: pretend success so bots learn nothing.
  if (typeof raw.website === "string" && raw.website.trim()) return NextResponse.json({ ok: true });
  const botCheck = await verifyTurnstile(req, body.context?.turnstileToken, "public_form");
  if (!botCheck.ok) return NextResponse.json({ error: botCheck.error }, { status: botCheck.status });
  if (raw.consent !== "yes") return NextResponse.json({ error: "Please agree to the Privacy Notice to continue." }, { status: 400 });

  const clean: Record<string, string> = {};
  for (const f of def.fields) {
    // A follow-up field (showIf) counts only when its trigger has the matching answer.
    if (f.showIf && raw[f.showIf.field] !== f.showIf.equals) continue;
    const v = typeof raw[f.name] === "string" ? (raw[f.name] as string).trim().slice(0, f.type === "textarea" || f.type === "multi" ? 4000 : 300) : "";
    if (f.required && !v) return NextResponse.json({ error: `Please fill in: ${f.label}` }, { status: 400 });
    if (v && f.type === "email" && !EMAIL_RE.test(v)) return NextResponse.json({ error: "Please enter a valid email." }, { status: 400 });
    if (v && f.type === "url" && !/^https?:\/\//i.test(v)) return NextResponse.json({ error: `${f.label} must start with http:// or https://` }, { status: 400 });
    if (v && f.type === "multi") {
      // Ticked options arrive joined with MULTI_SEPARATOR; every one must be an allowed option.
      const picked = [...new Set(v.split(MULTI_SEPARATOR).map((o) => o.trim()).filter(Boolean))];
      if (!picked.every((o) => f.options?.includes(o))) return NextResponse.json({ error: `Please choose valid options for ${f.label}` }, { status: 400 });
      clean[f.name] = picked.join(MULTI_SEPARATOR);
      continue;
    }
    if (v && f.options && !f.options.includes(v)) return NextResponse.json({ error: `Please choose a valid option for ${f.label}` }, { status: 400 });
    if (v && f.agentCode) {
      const code = agentCode(v);
      if (!code) return NextResponse.json({ error: `${f.label}: paste the mapiles.ai link that ends in ?ref= and a number, or type that number.` }, { status: 400 });
      clean[f.name] = code;
      continue;
    }
    if (v) clean[f.name] = v;
  }
  // A question about one posted property (0083) keeps the property's number.
  const property = def.type === "real-estate-property" && PROPERTY_CODE.test(String(body.context?.property ?? "")) ? String(body.context?.property) : undefined;
  const eventId = typeof body.context?.event_id === "string" ? body.context.event_id : undefined;

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Forms are not connected yet. Please email flameph.org@gmail.com." }, { status: 503 });

  const ipHash = await clientIpHash();
  const limit = await checkRateLimit(req, "public_form");
  if (!limit) return NextResponse.json({ error: "Forms are temporarily unavailable." }, { status: 503 });
  if (!limit.allowed) return NextResponse.json({ error: "Too many submissions. Please try again later." }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });

  const supabase = await createClient();
  const userId = supabase ? (await supabase.auth.getUser()).data.user?.id ?? null : null;
  if (def.membersOnly && !userId) return NextResponse.json({ error: "Please sign up or log in first. This form is for FLAME PH members." }, { status: 401 });

  // Agreements ticked on the form: keep which version was accepted and when (server time, UTC).
  const acceptedAt = new Date().toISOString();
  for (const f of def.fields) {
    if (f.agreementVersion && clean[f.name] === "yes") { clean[`${f.name}_version`] = f.agreementVersion; clean[`${f.name}_at`] = acceptedAt; }
  }

  const { name, email, mobile, ...rest } = clean;
  const savedType = def.saveAs ?? def.type;
  // Real estate referral tracking (0084): a signed-in member who refers an owner, or the approved partner whose link was opened.
  let referredBy: { id: string; name: string; code: string } | null = null;
  let agentFrom: string | null = null;
  if (savedType === "real-estate-property") {
    if (def.kind === "refer_seller" && userId) {
      const { data: me } = await admin.from("profiles").select("full_name, member_code").eq("id", userId).maybeSingle();
      agentFrom = (await partnerRoleOf(admin, userId))?.code ?? null;
      referredBy = { id: userId, name: shortName(me?.full_name), code: me?.member_code ?? "" };
    } else if (def.kind !== "refer_seller") {
      const from = await findReferrer(admin, body.context?.by);
      if (from && from.id !== userId) { referredBy = from; agentFrom = from.agent; }
    }
  }
  // Whose Mapiles listing or affiliate link this came from: the property's own agent first, then the partner's.
  const agent = savedType === "real-estate-property" ? agentCode((property ? await propertyByCode(property) : null)?.facts?.source_ref) ?? agentFrom : null;
  const origin = { ...(referredBy ? { referred_by: `${referredBy.name} (${referredBy.code})` } : {}), ...(agent ? { mapiles_agent_code: agent } : {}) };
  const { data: saved, error } = await admin.from("submissions").insert({
    type: savedType, name: name ?? null, email: email ?? null, mobile: mobile ?? null,
    data: { ...(def.kind ? { request_kind: def.kind } : {}), ...(def.notificationAudience === "real-estate" ? { handled_by: RE_PARTNER } : {}), ...(property ? { property } : {}), ...origin, ...rest, ...(eventId ? { event_id: eventId } : {}) }, user_id: userId, ip_hash: ipHash,
  }).select("id").single();
  if (error) return NextResponse.json({ error: "Could not save. Please try again." }, { status: 500 });
  refreshMemberShell(userId); // a role sign-up opens its dashboard in My Workspaces on the next page

  // Real estate forms get a reference number from the database. The form is already saved, so a failed read only leaves it out.
  const refTable = REAL_ESTATE_REFERENCE_TABLES[savedType];
  const record = refTable ? (await admin.from(refTable).select("id, reference_number").eq("submission_id", saved.id).maybeSingle()).data : null;
  const reference: string | null = record?.reference_number ?? null;
  if (referredBy && record?.id) await recordReferral(admin, { referrer: referredBy.id, source: def.kind === "refer_seller" ? "form" : "link", inquiry: record.id, property, clientName: name });

  if (def.type === "event-registration" && eventId && supabase) {
    // Same seat rules as the event cards: verified account, no double booking, waitlist when full (0045).
    await supabase.rpc("event_take_seat", { p_event: eventId });
  }

  const lines = Object.entries({ ...clean, ...(property ? { property } : {}), ...origin }).map(([k, v]) => `${k}: ${v}`).join("\n");
  await sendEmail({
    to: def.notificationAudience === "real-estate" ? REAL_ESTATE_NOTIFY_TO : NOTIFY_TO,
    cc: def.partnership ? [PARTNER_CC] : undefined,
    subject: `[flameph.org] ${def.title}${name ? ` — ${name}` : ""}`,
    text: `New submission: ${def.title}\n\n${lines}${reference ? `\nreference: ${reference}` : ""}${eventId ? `\nevent_id: ${eventId}` : ""}\n\nManage it at /admin/submissions`,
    replyTo: email,
  });
  // Phone alert for the founder and admins (Admin > Settings > Phone alerts; off until the owner turns it on).
  await alertStaff({ title: `New: ${def.title}`.slice(0, 140), body: `${name ?? "Someone"} sent the "${def.title}" form. Open Admin > Form inbox.`, url: "/admin/submissions", tag: `form-${def.type}` }, userId);
  if (email) {
    await sendEmail({
      to: email,
      subject: "Natanggap namin ang iyong form — FLAME PH",
      text: `Hi ${name ?? ""},\n\n${def.success}\n\nForm: ${def.title}${reference ? `\nReference number: ${reference} (keep this for follow-up)` : ""}\n\nSalamat,\nFLAME PH\nflameph.org.`,
    });
  }
  return NextResponse.json({ ok: true, ...(reference ? { reference } : {}) });
}
