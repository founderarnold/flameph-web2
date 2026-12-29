import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { isPropertyPartner } from "@/lib/properties-server";
import { PROGRESS, RESULT_TEXT, type ReferralResult, type ReferralSource } from "@/lib/property-referral";
import { partnerRoleOf } from "@/lib/property-referral-server";
import { KIND_LABEL, agentCode } from "@/lib/real-estate-roles";
import { saveReferral } from "./actions";

const SOURCE: Record<ReferralSource, string> = { link: "Opened the partner's link", form: "Partner sent the owner's details", chat: "Asked in chat from the partner's link" };
const TONE = { counted: "bg-ok-soft text-ok", earlier: "bg-warn-soft text-warn", removed: "bg-bg-soft text-muted" } as const;
const CHIP = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold";

type Row = { id: string; referrer_id: string; client_id: string | null; who: "buyer" | "seller"; source: ReferralSource; property_code: string | null; result: ReferralResult; chat_status: string; ask: string | null; asked_at: string | null; answer: string | null; created_at: string;
  property_inquiries: { reference_number: string; name: string | null; mobile: string | null; status: string; requirement: Record<string, unknown> | null } | null };
const FILTERS = { "": "All", ask: "Asked to check", buyer: "Buyers", seller: "Sellers" } as const;

/** Who referred whom: every introduction, the partner behind it, and the result an admin can change. */
export default async function Referred({ searchParams }: { searchParams: Promise<{ show?: string; agent?: string; saved?: string; err?: string }> }) {
  const [{ db }, sp] = await Promise.all([adminContext(["super_admin", "admin"]), searchParams]);
  let query = db.from("property_referrals").select("*, property_inquiries(reference_number, name, mobile, status, requirement)").order("created_at", { ascending: false }).limit(200);
  if (sp.show === "buyer" || sp.show === "seller") query = query.eq("who", sp.show);
  if (sp.show === "ask") query = query.not("asked_at", "is", null).is("answer", null);
  const { data, error } = await query;
  const all = (data ?? []) as unknown as Row[];
  const codes = [...new Set(all.flatMap((r) => r.property_code ?? []))];
  const ids = [...new Set(all.flatMap((r) => [r.referrer_id, ...(r.client_id ? [r.client_id] : [])]))];
  const partners = [...new Set(all.map((r) => r.referrer_id))];
  const [{ data: people }, { data: listed }, kinds] = await Promise.all([
    ids.length ? db.from("profiles").select("id, full_name, member_code").in("id", ids) : Promise.resolve({ data: [] }),
    codes.length ? db.from("property_listings").select("code, facts").in("code", codes) : Promise.resolve({ data: [] }),
    Promise.all(partners.map(async (id) => { const [ok, role] = await Promise.all([isPropertyPartner(db, id), partnerRoleOf(db, id)]); return [id, { text: role ? `${role.title ?? KIND_LABEL[role.kind]}${role.title ? `, ${KIND_LABEL[role.kind]}` : ""}` : ok ? "Admin" : "Not an approved partner yet", code: role?.code ?? null }] as const; })),
  ]);
  const who = new Map(((people ?? []) as { id: string; full_name: string | null; member_code: string | null }[]).map((p) => [p.id, p]));
  const kindOf = new Map(kinds);
  const listing = new Map(((listed ?? []) as { code: string; facts: Record<string, unknown> | null }[]).map((p) => [p.code, agentCode(p.facts?.source_ref)]));
  // Whose Mapiles listing or link it came from: as saved with the request, else the property's agent, else the partner's.
  const agentOf = (r: Row) => agentCode(r.property_inquiries?.requirement?.mapiles_agent_code) ?? listing.get(r.property_code ?? "") ?? kindOf.get(r.referrer_id)?.code ?? null;
  const agent = agentCode(sp.agent), rows = agent ? all.filter((r) => agentOf(r) === agent) : all;
  return (
    <div className="space-y-4">
      <Link href="/admin/real-estate" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">Real Estate overview</Link>
      <h1 className="text-3xl font-extrabold text-primary">Who referred whom</h1>
      <p className="max-w-3xl text-muted">Every buyer and property owner who came through a partner. This is a record of introductions only. No pay or commission is computed here.</p>
      {sp.saved && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">Saved.</p>}
      {sp.err && <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 font-semibold">That didn&apos;t save. Please try again.</p>}
      <nav aria-label="Show" className="flex flex-wrap gap-2">{Object.entries(FILTERS).map(([k, v]) => <Link key={k} href={`/admin/real-estate/referred${k ? `?show=${k}` : ""}`} aria-current={(sp.show ?? "") === k ? "page" : undefined} className={`${CHIP} ${(sp.show ?? "") === k ? "border-primary bg-primary text-white" : "border-line text-primary"}`}>{v}</Link>)}</nav>
      <form className="flex flex-wrap items-end gap-2"><label className="label block">Mapiles agent code<input name="agent" inputMode="numeric" defaultValue={agent ?? ""} maxLength={2000} className="input mt-1 min-h-11 text-base" /></label><button className="btn btn-outline min-h-11">Show</button>{agent && <Link href="/admin/real-estate/referred" className="inline-flex min-h-11 items-center px-2 font-semibold text-primary underline">Show all</Link>}</form>
      {error ? <p className="card p-4">Referral records open after the next database update.</p> : rows.length === 0 ? <p className="card p-4 text-muted">Nothing here yet.</p> : (
        <ul className="space-y-3" data-referred={rows.length}>{rows.map((r) => {
          const q = r.property_inquiries, partner = who.get(r.referrer_id);
          const owner = q?.requirement?.owner_name, client = r.source === "form" && typeof owner === "string" ? owner : q ? q.name : who.get(r.client_id ?? "")?.full_name;
          return (
            <li key={r.id} id={`r-${r.id}`} className="card scroll-mt-24 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 text-lg [overflow-wrap:anywhere]"><b>{partner?.full_name || "Member"}</b> referred <b>{client || "someone"}</b> <span className="text-muted">({r.who})</span></p>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE[r.result]}`}>{r.result === "counted" ? "Recorded to this partner" : RESULT_TEXT[r.result].text.replace("you", "this partner")}</span>
              </div>
              <p className="mt-1 text-[15px]">Partner: <b>{kindOf.get(r.referrer_id)?.text}</b>{partner?.member_code && ` · ${partner.member_code}`}</p>
              {agentOf(r) && <p className="text-[15px]" data-agent>From Mapiles agent code: <Link href={`/admin/real-estate/referred?agent=${agentOf(r)}`} className="inline-flex min-h-11 items-center font-bold text-primary underline">{agentOf(r)}</Link></p>}
              <p className="text-sm text-muted">{SOURCE[r.source]}{r.property_code && ` · ${r.property_code}`} · Progress: {PROGRESS[q?.status ?? r.chat_status] ?? "In progress"} · {new Date(r.created_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}{q && <> · Reference <Link href="/admin/real-estate/properties" className="font-mono underline">{q.reference_number}</Link></>}</p>
              {r.ask && <p className="mt-2 rounded-xl bg-warn-soft p-3 text-[15px] [overflow-wrap:anywhere]"><b>The partner asks:</b> {r.ask}</p>}
              <details open={Boolean(r.ask && !r.answer)} className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary underline">Change or answer</summary>
                <form action={saveReferral} className="grid gap-3 sm:grid-cols-2"><input type="hidden" name="referral" value={r.id} />
                  <label className="label block">Result<select name="result" defaultValue={r.result} className="input mt-1 min-h-11 w-full text-base"><option value="counted">Recorded to this partner</option><option value="earlier">Introduced earlier by someone else</option><option value="removed">Not recorded to this partner</option></select></label>
                  {r.source === "chat" && <label className="label block">Progress<select name="chat_status" defaultValue={r.chat_status} className="input mt-1 min-h-11 w-full text-base">{["new", "reviewing", "contacted", "matching", "closed"].map((k) => <option key={k} value={k}>{PROGRESS[k]}</option>)}</select></label>}
                  <label className="label block sm:col-span-2">Answer to the partner (optional)<textarea name="answer" defaultValue={r.answer ?? ""} maxLength={500} rows={2} className="input mt-1 w-full text-base" /></label>
                  <button className="btn btn-primary min-h-12 sm:w-fit">Save</button></form></details>
            </li>
          );
        })}</ul>
      )}
    </div>
  );
}
