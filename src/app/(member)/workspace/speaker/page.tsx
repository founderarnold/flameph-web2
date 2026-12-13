import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { TabShell } from "@/components/shell/TabShell";
import { LinkList, MySignups, Stats } from "@/components/workspace/MySignups";
import { mySignups } from "@/lib/role-signups-server";
import { list, type EventRow } from "@/lib/content";
import { focusRegionOf, inRegion } from "@/lib/regions";

export const metadata = { title: "Resource speaker dashboard", robots: { index: false } };

const TALKS = ["workshop", "training", "webinar", "talk"];
const TYPE: Record<string, string> = { workshop: "Workshop", training: "Training", webinar: "Webinar", talk: "Talk" };
const day = (iso: string) => new Date(iso).toLocaleString("en-PH", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

/**
 * Resource speakers (1 Dec 2026). No speaker role exists; this is the member's own dashboard, shown in My Workspaces
 * once they signed up (resource speaker form, speaker and mentor waitlist, or workshop sign-up as a speaker).
 * It shows their own sign-ups and the public list of upcoming workshops, trainings, webinars and talks.
 */
export default async function SpeakerDashboard() {
  const { supabase, user } = await requireUser("/workspace/speaker");
  const [signups, { data: profile }, events] = await Promise.all([
    mySignups(user.id, user.email ?? null, !!user.email_confirmed_at),
    supabase.from("profiles").select("province").eq("id", user.id).maybeSingle(),
    list<EventRow>({ table: "events", order: "starts_at", ascending: true, limit: 200 }),
  ]);
  const region = focusRegionOf(profile?.province);
  const now = Date.now();
  const upcoming = events.filter((e) => TALKS.includes(e.type) && e.status === "scheduled" && new Date(e.starts_at).getTime() >= now);
  const isNear = (e: EventRow) => !!region && inRegion(e, region);
  const shown = [...upcoming.filter(isNear), ...upcoming.filter((e) => !isNear(e))].slice(0, 6);
  const online = upcoming.filter((e) => e.online_url).length;
  const past = events.filter((e) => TALKS.includes(e.type) && e.status === "completed").length;

  return (
    <TabShell title="Resource Speaker Dashboard" fil="Resource speaker · Ibahagi ang kaalaman mo"
      intro="Your speaker sign-up and the upcoming workshops, trainings and talks where FLAME PH needs speakers.">
      <MySignups group="resource_speaker" signups={signups} />

      <Stats items={[
        { label: "Upcoming sessions", value: upcoming.length, href: "#talks-h" },
        { label: region ? `Near you (${region.name})` : "Near you", value: upcoming.filter(isNear).length, href: "#talks-h" },
        { label: "Online sessions", value: online },
        { label: "Past sessions held", value: past, href: "/workshops/gallery" },
      ]} />

      <section aria-labelledby="talks-h" className="space-y-2">
        <h2 id="talks-h" className="text-lg font-bold">Upcoming workshops, trainings and talks</h2>
        {shown.length === 0 ? (
          <p className="card p-4 text-sm text-muted">No sessions are scheduled yet. When LGUs and chapters request workshops, our team matches speakers by area and topic and contacts you.</p>
        ) : (
          <ul className="card divide-y divide-line">
            {shown.map((e) => (
              <li key={e.id} className="px-4 py-3">
                <p className="text-xs font-bold uppercase text-flame-strong">{TYPE[e.type] ?? e.type}{isNear(e) ? " · Near you" : ""}</p>
                <p className="font-semibold">{e.title}</p>
                <p className="text-sm text-muted">{day(e.starts_at)} · {[e.venue, e.city, e.province].filter(Boolean).join(", ") || (e.online_url ? "Online" : "Venue to follow")}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">Want to speak at one of these? Tell us on the workshop sign-up (choose Speaker) and name the session. Speaking is volunteer work; never charge the participants.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/workshops/join" className="btn btn-primary min-h-11">Offer to speak at a workshop</Link>
          <Link href="/workshops" className="btn btn-outline min-h-11">All workshops</Link>
        </div>
      </section>

      <LinkList id="prep-h" title="Prepare and promote" links={[
        { href: "/get-involved/resource-speaker", label: "Update your topics", text: "Send an updated speaker profile when your topics or availability change." },
        { href: "/workshops/gallery", label: "Workshop gallery", text: "Photos and attendance from past workshops." },
        { href: "/negosyo-talks", label: "FLAME Talks with MSMEs", text: "Talks and stories you can share or join." },
        { href: "/trainings-webinars", label: "Trainings and webinars", text: "Online sessions open to everyone." },
        { href: "/academy", label: "Academy", text: "Course topics members are learning now." },
        { href: "/account/profile", label: "Update your profile", text: "A clear photo and headline help organizers introduce you." },
      ]} />
    </TabShell>
  );
}
