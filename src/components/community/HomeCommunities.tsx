import Link from "next/link";
import { Section } from "@/components/ui";
import { fmtCount } from "@/lib/communities";
import { communitiesFor, getCountChanges, getReach, reachIsShown } from "@/lib/communities-server";
import { CommunityGrid } from "./CommunityReach";

/** Homepage section right under the live numbers: up to 6 communities (featured first), then a link to all on /impact. */
export async function HomeCommunities() {
  const reach = await getReach();
  if (!reachIsShown(reach)) return null;
  const items = communitiesFor(reach, "home");
  if (!items.length) return null;
  const changes = await getCountChanges();
  return (
    <Section id="communities" title="Join Our Growing FLAME PH Communities"
      intro="Official FLAME PH groups and pages. Joining or following happens on the platform itself, in a new tab.">
      <CommunityGrid items={items} max={6} moreHref="/impact#communities" place="home" changes={changes} />
    </Section>
  );
}

/**
 * Phase 5 (master prompt review, item A3-9): one short reach line right below the homepage hero, linking down to the
 * full "Live sa database" section, because most phone visitors never scroll that far. Hidden until a community counts.
 */
export async function HomeReachTeaser() {
  const r = await getReach();
  if (!reachIsShown(r)) return null;
  return (
    <p className="mb-6 rounded-2xl bg-primary-soft px-4 py-3 text-sm sm:text-base" data-reach="teaser">
      <span className="font-bold text-flame-strong">FLAME PH community reach:</span>{" "}
      <b className="text-primary">{r.approximate ? "about " : ""}{fmtCount(r.reach_total)} people</b> in {fmtCount(r.communities_in_total)} official communities and FLAMEPH.org.{" "}
      <Link href="#stats-h" className="inline-flex min-h-11 items-center font-semibold text-primary underline sm:min-h-0">See the live numbers ↓</Link>
    </p>
  );
}
