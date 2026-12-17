import { Section } from "@/components/ui";
import { communitiesFor, getReach, reachIsShown } from "@/lib/communities-server";
import { CommunityGrid } from "./CommunityReach";

/** Homepage section right under the live numbers: up to 6 communities (featured first), then a link to all on /impact. */
export async function HomeCommunities() {
  const reach = await getReach();
  if (!reachIsShown(reach)) return null;
  const items = communitiesFor(reach, "home");
  if (!items.length) return null;
  return (
    <Section id="communities" title="Join Our Growing FLAME PH Communities"
      intro="Official FLAME PH groups and pages. Joining or following happens on the platform itself, in a new tab.">
      <CommunityGrid items={items} max={6} moreHref="/impact#communities" place="home" />
    </Section>
  );
}
