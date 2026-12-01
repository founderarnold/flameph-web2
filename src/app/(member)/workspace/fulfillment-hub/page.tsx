import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { TabShell } from "@/components/shell/TabShell";
import { LinkList, MySignups, Stats } from "@/components/workspace/MySignups";
import { mySignups } from "@/lib/role-signups-server";
import { FULFILLMENT_LINKS, FULFILLMENT_PREFIX } from "@/lib/fulfillment";
import { goHref } from "@/lib/ecosystem";
import { NO_MONEY_EN } from "@/lib/legal-text";
import { shortTime } from "@/lib/messages";

export const metadata = { title: "Fulfillment hub dashboard", robots: { index: false } };

const STEPS = [
  { key: "new", text: "We received your sign-up." },
  { key: "contacted", text: "Our team calls or visits to see your space, staff and delivery set-up." },
  { key: "terms", text: "Terms and any fees are explained in writing before anything starts. Nothing is charged by joining." },
  { key: "pilot", text: "The pilot opens in your area and member brands start sending products to your hub." },
];

/**
 * Fulfillment hub operators (1 Dec 2026). There is no hub-operator role: this is the member's own dashboard, shown in
 * My Workspaces once they signed up (Micro Fulfillment waitlist as hub operator, or the fulfillment partner form).
 * Everything here is the member's own data or what every member already sees on the Fulfillment tab (RLS unchanged).
 */
export default async function FulfillmentHubDashboard() {
  const { supabase, user } = await requireUser("/workspace/fulfillment-hub");
  const [signups, open, mine, offers] = await Promise.all([
    mySignups(user.id, user.email ?? null, !!user.email_confirmed_at),
    supabase.from("service_requests").select("id, title, created_at").like("title", `${FULFILLMENT_PREFIX}%`).is("provider_id", null).eq("status", "open")
      .neq("requester_id", user.id).order("created_at", { ascending: false }).limit(5),
    supabase.from("service_requests").select("id", { count: "exact", head: true }).like("title", `${FULFILLMENT_PREFIX}%`).eq("provider_id", user.id),
    supabase.from("feed_posts").select("id", { count: "exact", head: true }).eq("kind", "fulfillment").eq("author_id", user.id).eq("status", "published"),
  ]);
  const hub = signups.filter((s) => s.keys.includes("fulfillment_hub"));
  const reached = hub.some((s) => s.status === "contacted" || s.status === "done") ? 1 : hub.length ? 0 : -1;
  const requests = (open.error ? [] : open.data ?? []) as { id: string; title: string; created_at: string }[];

  return (
    <TabShell title="Fulfillment Hub Dashboard" fil="Fulfillment hub operator · Kita mula sa espasyo mo"
      intro="Your hub sign-up, fulfillment work other members are asking for, and the steps to the Micro Fulfillment pilot.">
      <MySignups group="fulfillment_hub" signups={signups} />

      <Stats items={[
        { label: "Open fulfillment requests", value: requests.length >= 5 ? "5+" : requests.length, href: "#open-h" },
        { label: "Jobs sent to you", value: mine.count ?? 0, href: "/requests" },
        { label: "Your fulfillment offers", value: offers.count ?? 0, href: "/fulfillment#offers" },
      ]} />

      <section aria-labelledby="steps-h" className="card p-4">
        <h2 id="steps-h" className="text-lg font-bold">Steps to the pilot</h2>
        <ol className="mt-2 space-y-2">
          {STEPS.map((s, i) => (
            <li key={s.key} className="flex gap-3" aria-current={i === reached + 1 ? "step" : undefined}>
              <span aria-hidden className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${i <= reached ? "bg-ok text-white" : i === reached + 1 ? "bg-flame text-white" : "bg-bg-soft text-muted"}`}>{i <= reached ? "✓" : i + 1}</span>
              <span className={i <= reached ? "text-muted" : ""}>{s.text}{i <= reached && <span className="sr-only"> (done)</span>}{i === reached + 1 && <span className="sr-only"> (next)</span>}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="open-h" className="space-y-2">
        <h2 id="open-h" className="text-lg font-bold">Members asking for fulfillment help</h2>
        {requests.length === 0 ? (
          <p className="card p-4 text-sm text-muted">No open requests right now. Post an offer so members know your hub can produce, pack, store or deliver.</p>
        ) : (
          <ul className="card divide-y divide-line">
            {requests.map((r) => (
              <li key={r.id}><Link href={`/requests/${r.id}`} className="flex min-h-11 items-baseline justify-between gap-2 px-4 py-3 hover:bg-bg-soft">
                <span className="truncate font-semibold">{r.title.slice(FULFILLMENT_PREFIX.length)}</span><span className="shrink-0 text-xs text-muted">{shortTime(r.created_at)}</span>
              </Link></li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <Link href="/new-post?kind=fulfillment" className="btn btn-primary min-h-11">Post a fulfillment offer</Link>
          <Link href="/fulfillment" className="btn btn-outline min-h-11">Open the Fulfillment tab</Link>
        </div>
        <p className="text-sm text-muted">{NO_MONEY_EN}</p>
      </section>

      <LinkList id="tools-h" title="Tools for your hub" links={[
        ...FULFILLMENT_LINKS.map((l) => ({ href: goHref("negosyodepot", l.to, l.label), label: l.label, text: l.text })),
        { href: "/workspace/calculators?calc=franchise-unit-economics", label: "Micro-fulfillment unit economics", text: "Check if a hub pays for itself before you commit space and staff." },
        { href: "/workspace/calculators?calc=fleet-cost", label: "Vehicle and fleet operating cost", text: "Cost per delivery for your riders or vehicle." },
        { href: "/records", label: "Transaction records", text: "Record finished jobs with the other member; both confirm." },
        { href: "/partner-us", label: "Become an accredited partner", text: "For hubs that want appointed territories and commissions." },
      ]} />
    </TabShell>
  );
}
