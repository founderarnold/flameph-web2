import { list, type EventRow } from "@/lib/content";
import { eventIcs } from "@/lib/workshops";

// "Add to my calendar" file for one workshop session (Phase 4, 0048). Built from the same events row as the page, so
// after a reschedule it carries the new date and venue with a higher SEQUENCE, and calendars update the same entry.

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const e = (await list<EventRow & { published: boolean }>({ table: "events", filters: { slug, type: ["workshop", "training"] }, limit: 1 }))[0];
  if (!e || e.status === "draft") return new Response("Not found", { status: 404 });
  const ics = eventIcs({ ...e, slug: e.slug ?? slug });
  return new Response(ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="flameph-${slug.replace(/[^a-z0-9-]/gi, "").slice(0, 80)}.ics"`,
      "cache-control": "no-store",
    },
  });
}
