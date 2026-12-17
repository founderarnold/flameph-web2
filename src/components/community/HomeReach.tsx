import { getReach, reachIsShown } from "@/lib/communities-server";
import { ReachStrip } from "./CommunityReach";

/** Member Home: one compact reach line (signed-in members never see the homepage, they are sent to /home). */
export async function HomeReach() {
  const reach = await getReach();
  return reachIsShown(reach) ? <ReachStrip r={reach} /> : null;
}
