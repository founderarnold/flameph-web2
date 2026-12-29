import { requireUser } from "@/lib/auth";
import { INDUSTRY_NAMES } from "@/lib/industries";
import { isPostKind } from "@/lib/feed-rules";
import { Composer } from "@/components/feed/Composer";
import { Notice } from "@/components/ui";
import { JoinLeave } from "@/components/people/JoinLeave";
import { getGroup } from "@/lib/groups-data";
import { isGroupSlug } from "@/lib/groups";
import { PROPERTY_CODE, needsCheck } from "@/lib/properties";
import { propertyByCode } from "@/lib/properties-server";
import { referrerIn } from "@/lib/property-referral";
import { propertyStory } from "@/lib/property-share-server";
import { createAdminClient } from "@/lib/supabase/server";
import { cleanShareSites } from "@/lib/shared-stories";

export const metadata = { title: "New Post" };

/** New Post tab: opens the composer directly. Publishing returns the member to the Home feed, scrolled to the new post. */
export default async function NewPostTab({ searchParams }: { searchParams: Promise<{ kind?: string; industry?: string; group?: string; share?: string | string[]; story?: string; property?: string; by?: string; lang?: string }> }) {
  const sp = await searchParams;
  const shareAsked = typeof sp.share === "string" && /^[a-z,]{1,60}$/.test(sp.share) ? sp.share : "";
  const story = sp.story === "1";
  // "Share to my FLAME PH story" on a property: the caption, link and picture are already in.
  const code = story && typeof sp.property === "string" && PROPERTY_CODE.test(sp.property) ? sp.property : "";
  const by = code ? referrerIn({ by: sp.by }) : null;
  // Keep "Create story" (and another site's choice) through sign-in.
  const keep = new URLSearchParams({ ...(shareAsked ? { share: shareAsked } : {}), ...(story ? { story: "1" } : {}), ...(code ? { property: code, ...(by ? { by } : {}), ...(sp.lang === "en" ? { lang: "en" } : {}) } : {}) }).toString();
  const { supabase, user } = await requireUser(keep ? `/new-post?${keep}` : "/new-post");
  const [{ data: p }, { data: biz }, friendsCheck, found] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("businesses").select("sector, subsector").eq("owner_id", user.id).limit(1).maybeSingle(),
    supabase.from("friendships").select("status", { count: "exact", head: true }).limit(1),
    isGroupSlug(sp.group) ? getGroup(supabase, sp.group, user.id) : Promise.resolve(null),
  ]);
  // "Create story" on NegosyoDepot, MarketplacePH or Manager's Pizza opens here with that site already ticked.
  const share = cleanShareSites(([] as string[]).concat(sp.share ?? []).flatMap((x) => x.split(",")));
  const listing = code ? await propertyByCode(code) : null;
  const start = listing?.status === "live" && !needsCheck(listing.checked_on) ? await propertyStory(createAdminClient(), user.id, listing, sp.lang, by) : undefined;
  const group = found?.group ? { slug: found.group.slug, name: found.group.name } : null;
  // Start on the industry the member works in: the one asked for, their business's, or the first they picked.
  const picked = [sp.industry, biz?.sector, ...((p?.industries as string[] | undefined) ?? [])].find((x) => x && INDUSTRY_NAMES.includes(x));
  const category = start ? "Services||Real estate" : picked ? (picked === biz?.sector && biz?.subsector ? `${picked}||${biz.subsector}` : picked) : "";
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-extrabold">{story ? "Create story" : "New Post"}</h1>
      <p className="mb-4 text-muted">{start
        ? <>Check the picture and caption, then press <b>Share story</b>. It shows in Stories for 3 days, and in the Home feed.</>
        : story
        ? <>Add photos or a short video, a sound if you like, and share. It shows full screen in Stories for 3 days, and in the Home feed.</>
        : <><span lang="fil">Ibahagi sa komunidad.</span> Your post appears in the Home feed and the forum.</>}</p>
      {group && !found?.member && (
        <div className="mb-4 space-y-2"><Notice tone="info">Join {group.name} first, then you can post in it.</Notice>
          <JoinLeave slug={group.slug} member={false} name={group.name} back={`/new-post?group=${group.slug}`} /></div>
      )}
      <div className="card p-4 sm:p-5">
        <Composer kind={isPostKind(sp.kind) ? sp.kind : start ? "offer" : "update"} category={category} group={group && found?.member ? group : null} friendsAvailable={!friendsCheck.error} userId={user.id} investorAuthor={p?.member_type === "investor_funder"} share={share} story={story} start={start} />
      </div>
    </div>
  );
}
