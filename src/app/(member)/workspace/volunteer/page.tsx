import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { TabShell } from "@/components/shell/TabShell";
import { LinkList, MySignups, Stats } from "@/components/workspace/MySignups";
import { mySignups } from "@/lib/role-signups-server";
import { FULFILLMENT_PREFIX } from "@/lib/fulfillment";
import { list, type EventRow } from "@/lib/content";
import { focusRegionOf, inRegion } from "@/lib/regions";
import { shortTime } from "@/lib/messages";

export const metadata = { title: "Volunteer professional dashboard", robots: { index: false } };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "Asia/Manila" });

/**
 * Volunteer professionals (1 Dec 2026): mentors, professional-service volunteers and general volunteers. No role exists
 * for them; this is the member's own dashboard, shown in My Workspaces once they signed up. It shows their own sign-ups,
 * open member requests (the same list every member sees in Requests and quotes) and upcoming public events near them.
 */
export default async function VolunteerDashboard() {
  const { supabase, user } = await requireUser("/workspace/volunteer");
  const [signups, open, { data: profile }, events] = await Promise.all([
    mySignups(user.id, user.email ?? null, !!user.email_confirmed_at),
    supabase.from("service_requests").select("id, title, category, created_at").is("provider_id", null).eq("status", "open").neq("requester_id", user.id)
      .not("title", "like", `${FULFILLMENT_PREFIX}%`).order("created_at", { ascending: false }).limit(5),
    supabase.from("profiles").select("province, chapter_id").eq("id", user.id).maybeSingle(),
    list<EventRow>({ table: "events", order: "starts_at", ascending: true, limit: 200 }),
  ]);
  const { data: chapter } = profile?.chapter_id
    ? await supabase.from("chapters").select("name, slug, leader_name").eq("id", profile.chapter_id).eq("published", true).maybeSingle()
    : { data: null };
  const region = focusRegionOf(profile?.province);
  const now = Date.now();
  const upcoming = events.filter((e) => e.status === "scheduled" && new Date(e.starts_at).getTime() >= now);
  const near = (region ? upcoming.filter((e) => inRegion(e, region)) : upcoming).slice(0, 4);
  const asks = (open.error ? [] : open.data ?? []) as { id: string; title: string; category: string; created_at: string }[];

  return (
    <TabShell title="Volunteer Professional Dashboard" fil="Volunteer professional · Ibahagi ang galing mo"
      intro="Your volunteer sign-up, members asking for help, and events near you that need mentors and helpers.">
      <MySignups group="volunteer_pro" signups={signups} />

      <Stats items={[
        { label: "Members asking for help", value: asks.length >= 5 ? "5+" : asks.length, href: "#asks-h" },
        { label: region ? `Events in ${region.name}` : "Upcoming events", value: near.length, href: "#events-h" },
      ]} />

      <section aria-labelledby="asks-h" className="space-y-2">
        <h2 id="asks-h" className="text-lg font-bold">Members asking for help</h2>
        {asks.length === 0 ? (
          <p className="card p-4 text-sm text-muted">No open requests right now. New ones also show in Requests and quotes.</p>
        ) : (
          <ul className="card divide-y divide-line">
            {asks.map((r) => (
              <li key={r.id}><Link href={`/requests/${r.id}`} className="block min-h-11 px-4 py-3 hover:bg-bg-soft">
                <span className="flex items-baseline justify-between gap-2"><span className="truncate font-semibold">{r.title}</span><span className="shrink-0 text-xs text-muted">{shortTime(r.created_at)}</span></span>
                <span className="block text-sm text-muted">{r.category}</span>
              </Link></li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">Volunteer work is free for the MSME. Never ask an MSME to pay for volunteer work; if you offer a paid service, say so clearly before you start.</p>
        <Link href="/requests" className="btn btn-outline min-h-11">All requests and quotes</Link>
      </section>

      <section aria-labelledby="events-h" className="space-y-2">
        <h2 id="events-h" className="text-lg font-bold">{region ? `Events in ${region.name}` : "Upcoming events"}</h2>
        {near.length === 0 ? (
          <p className="card p-4 text-sm text-muted">No upcoming events listed yet. Chapters and workshops are added by the FLAME PH team.</p>
        ) : (
          <ul className="card divide-y divide-line">
            {near.map((e) => (
              <li key={e.id} className="px-4 py-3"><p className="font-semibold">{e.title}</p>
                <p className="text-sm text-muted">{day(e.starts_at)} · {[e.city, e.province].filter(Boolean).join(", ") || (e.online_url ? "Online" : "Venue to follow")}</p></li>
            ))}
          </ul>
        )}
        <Link href={region ? `/chapters/${region.slug}` : "/trainings-webinars"} className="inline-flex min-h-11 items-center font-semibold text-primary underline">{region ? `See ${region.name} chapters and events` : "Trainings and webinars"}</Link>
      </section>

      {chapter && (
        <section aria-labelledby="chapter-h" className="card p-4">
          <h2 id="chapter-h" className="text-lg font-bold">Your chapter: {chapter.name}</h2>
          <p className="mt-1 text-sm text-muted">{chapter.leader_name ? `Led by ${chapter.leader_name}. Offer your skills at the next meetup.` : "This chapter has no leader yet. You could help build it."}</p>
          <Link href={chapter.leader_name ? "/groups" : "/get-involved/chapter-builder#builder"} className="inline-flex min-h-11 items-center font-semibold text-primary underline">{chapter.leader_name ? "Open your chapter group" : "Volunteer as Chapter Builder"}</Link>
        </section>
      )}

      <LinkList id="more-h" title="Grow as a volunteer" links={[
        { href: "/account/profile", label: "Update your profile", text: "Choose Professional or service expert as your profile type so members can find you." },
        { href: "/volunteering", label: "Ways to volunteer", text: "Mentoring, speaking, professional services and chapter work." },
        { href: "/get-involved/resource-speaker", label: "Also volunteer as a resource speaker", text: "Give talks at workshops and chapter meetups." },
        { href: "/account/rewards", label: "My Rewards & Referrals", text: "Points for events, reviews and members you invite." },
      ]} />
    </TabShell>
  );
}
