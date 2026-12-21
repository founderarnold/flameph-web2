import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { verifySiteMessage } from "@/lib/sso";
import { notify } from "@/lib/notify";
import { posHref } from "@/lib/pos";
import { pointUnlocks } from "@/lib/ecosystem-points";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200, headers?: Record<string, string>) => NextResponse.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const plain = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/https?:\/\/\S+/gi, "").replace(/\s+/g, " ").trim().slice(0, max);
const peso = (n: number) => `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * POS Plus daily sales summary (owner, 21 Dec 2026). FLAME POS sends, once a day, yesterday's totals for a business
 * whose owner turned the summary on; FLAME PH delivers it to the owner's phone and email through notify() ("Alerts from
 * FLAME sites" in Settings), so FLAME POS needs no email or push service of its own.
 *   POST { token }  signed with SSO_SECRET_FLAMEPOS, typ "daily-summary",
 *   claims { owner_email, business, day "YYYY-MM-DD", sales, transactions, top? }
 * Only numbers and short names come here, never customers or receipts. Sent only while the owner has POS Plus
 * (750+ points earned). Answers { sent, push, email } or { sent: false, reason }.
 */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > 8_000) return json({ error: "too_large" }, 413);
  const token = String((await req.json().catch(() => null))?.token ?? "");
  const msg = verifySiteMessage("flamepos", "daily-summary", token);
  if (!msg) return json({ error: "bad_signature" }, 401);
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: "site:flamepos" });
  if (limit && !limit.allowed) return json({ error: "rate_limited" }, 429, retryAfterHeaders(limit.retryAfter));

  const email = String(msg.owner_email ?? "").trim().toLowerCase().slice(0, 200);
  const day = String(msg.day ?? "");
  const sales = Number(msg.sales), count = Number(msg.transactions);
  const business = plain(msg.business, 80) || "Your business";
  const top = plain(msg.top, 80);
  if (!EMAIL.test(email) || !DAY.test(day) || !Number.isFinite(sales) || sales < 0 || !Number.isInteger(count) || count < 0) return json({ error: "bad_message" }, 400);

  const admin = createAdminClient();
  if (!admin) return json({ error: "unavailable" }, 503);
  const { data: userId, error } = await admin.rpc("member_id_for_verified_email", { p_email: email });
  if (error) return json({ error: "unavailable" }, 503);
  if (!userId) return json({ sent: false, reason: "unknown_member" });
  const { data: profile } = await admin.from("profiles").select("status").eq("id", userId).maybeSingle();
  if (profile?.status !== "active") return json({ sent: false, reason: "not_active" });
  const { data: pts, error: pErr } = await admin.rpc("member_points_raw", { uid: userId });
  if (pErr) return json({ error: "unavailable" }, 503);
  const earned = Number((Array.isArray(pts) ? pts[0] : pts)?.earned ?? 0);
  if (!pointUnlocks(earned).find((u) => u.key === "pos_plus")?.unlocked) return json({ sent: false, reason: "locked" });

  const average = count ? sales / count : 0;
  const title = `${business}: ${peso(sales)} in sales on ${day}`;
  const body = `${count} ${count === 1 ? "sale" : "sales"}, average ${peso(average)}${top ? `. Best seller: ${top}` : ""}.`;
  const url = posHref("/?view=reports");
  const result = await notify(userId as string, "sites", {
    title, body, url, tag: `flamepos:daily:${day}`,
    email: { subject: title, text: `Daily sales summary from FLAME POS for ${day}.\n\nSales: ${peso(sales)}\nNumber of sales: ${count}\nAverage sale: ${peso(average)}${top ? `\nBest seller: ${top}` : ""}\n\nThis is a POS Plus extra, free with your FLAME PH reward points. Turn it off in FLAME POS on the Reports page.` },
  });
  return json({ sent: true, ...result });
}
