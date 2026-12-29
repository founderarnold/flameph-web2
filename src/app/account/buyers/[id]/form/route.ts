import { getSession } from "@/lib/auth";
import { openBuyer } from "@/lib/buyers-server";
import { dayText } from "@/lib/properties";
import { getPartner, propertyByCode } from "@/lib/properties-server";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const peso = (v?: string) => (Number(v) ? `₱${Number(v).toLocaleString("en-PH")}` : "");
const sum = (...v: (string | undefined)[]) => peso(String(v.reduce((n, x) => n + (Number(x) || 0), 0)));

/** Corporate H's Buyer's Application / Reservation Form, filled in and ready to print on one page. Never cached. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user } = await getSession(), db = createAdminClient();
  const b = user && db ? await openBuyer(db, (await params).id, user.id) : null;
  if (!b?.answers) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const a = b.answers, [p, partner, { data: seller }] = await Promise.all([b.property ? propertyByCode(b.property) : null, getPartner(), b.partner_id ? db!.from("profiles").select("full_name").eq("id", b.partner_id).maybeSingle() : Promise.resolve({ data: null })]);
  const c = (label: string, v?: unknown, w = 1) => `<div style="grid-column:span ${w}"><small>${esc(label)}</small>${esc(v)}&nbsp;</div>`;
  const box = (on: boolean) => (on ? "☒" : "☐"), h = (t: string) => `<h2>${t}</h2>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Buyer's Application ${esc(b.reference)}</title><style>
*{box-sizing:border-box}body{font:14px/1.35 Arial,sans-serif;color:#000;max-width:800px;margin:0 auto;padding:16px}header{display:flex;gap:12px;justify-content:space-between;align-items:flex-start}h1{font-size:24px;line-height:1.1;margin:0 0 8px}h2{background:#0048ad;color:#fff;font-size:15px;text-align:center;padding:5px;margin:10px 0 5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.g{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}.g>div{border:1px solid #000;padding:3px 6px;min-height:36px;overflow-wrap:anywhere}small{display:block;font-size:11px;color:#333}.photo{width:1in;height:1in;border:2px solid #000;display:grid;place-items:center;flex:none;font-size:12px}img{width:72px}.sign{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:44px}.sign div{border-top:1px solid #000;text-align:center;font-size:12px;padding-top:3px}button{font:700 16px Arial;min-height:48px;padding:0 20px;background:#00318a;color:#fff;border:0;border-radius:10px;margin-bottom:14px}@media(max-width:600px){.g{grid-template-columns:repeat(2,1fr)}.g>div{grid-column:span 2!important}}@media print{button,.no{display:none}body{padding:0;font-size:12px}.g{grid-template-columns:repeat(6,1fr)!important}@page{size:A4;margin:10mm}}</style></head><body>
<button onclick="print()">Print or save as PDF</button>
<header><div><h1>BUYER'S APPLICATION /<br>RESERVATION FORM</h1>${box(b.payment === "4ph")} 4PH Expanded Pag-IBIG Housing Loan<br>${box(b.payment === "pagibig")} Non-4PH / Regular Pag-IBIG Housing Loan<br>${box(!["4ph", "pagibig"].includes(b.payment))} Other: ${["4ph", "pagibig"].includes(b.payment) ? "" : esc(a.payment)}</div><div class="photo">1x1 Photo</div><div style="text-align:center"><img src="/partners/mapiles-realty-corporate-h.png" alt=""><br>Mapiles Realty<br><b>Corporate H Group</b></div></header>
<div class="g" style="margin-top:10px">${c("Subdivision or property", a.subdivision || p?.title, 3)}${c("Block, lot, sqm, type", a.unit, 3)}</div>
${h("Buyer's Personal Information")}<div class="g">${c("Full name", a.name, 4)}${c("Date of birth", a.birth_date && dayText(a.birth_date), 2)}${c("Address", [a.address, a.city, a.province].filter(Boolean).join(", "), 6)}${c("Email", a.email, 2)}${c("Spouse", a.spouse, 2)}${c("Gender", "", 2)}${c("Cellphone no.", a.mobile, 3)}${c("Marital status", a.marital_status, 3)}</div>
${h("Principal Borrower's Employment Information")}<div class="g">${c("Employer name", a.employer || a.work, 6)}${c("Position", a.position, 3)}${c("TIN no. (write by hand)", "", 3)}${c("Office address", a.office_address, 6)}</div>
${h("Co-Borrower's Employment Information")}<div class="g">${c("Name", a.co_name, 3)}${c("Employer name", a.co_employer, 3)}${c("Position", a.co_position, 3)}${c("TIN no. (write by hand)", "", 3)}${c("Office address", a.co_office, 6)}</div>
${h("Income Estimates")}<div class="g">${c("Principal: monthly income", peso(a.income), 2)}${c("Other monthly income", peso(a.other_income), 2)}${c("Total a month", sum(a.income, a.other_income), 2)}${c("Co-borrower: monthly income", peso(a.co_income), 2)}${c("Other monthly income", peso(a.co_other), 2)}${c("Total a month", sum(a.co_income, a.co_other), 2)}</div>
${h("Broker's Information")}<div class="g">${c("Broker name", `MAPILES REALTY - Corporate H Group${partner.broker_name ? ` (${partner.broker_name}, PRC license no. ${partner.prc_no})` : ""}`, 6)}${c("Team leader", "", 3)}${c("Sales associate", seller?.full_name, 3)}</div>
<p>Attachments: ☐ Reservation acknowledgement &nbsp; ☐ Valid IDs and other requirements</p><div class="sign"><div>Buyer's signature over printed name, date</div><div>Co-borrower's signature over printed name, date</div></div>
<p style="font-size:11px">Reference ${esc(b.reference)}. Prepared from the details the buyer sent on flameph.org. Not a loan approval. Please check every line before signing.</p></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" } });
}
