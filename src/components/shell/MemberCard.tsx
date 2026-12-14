import Link from "next/link";
import { mediaUrl } from "@/lib/content";
import { Avatar } from "@/components/ui";
import type { Suggestion } from "@/lib/suggestions";
import { MEMBER_TYPES, MEMBER_TYPE_TAGS, isMemberType } from "@/lib/investor";
import { FollowButton } from "./FollowButton";
import { startConversation } from "@/app/account/message-actions";

const followersLabel = (n: number) => `${n.toLocaleString("en-PH")} follower${n === 1 ? "" : "s"}`;

/**
 * A member to follow: their photo (or business logo, or initials), name and Verified badge, business name,
 * city or municipality and province, follower count, why they are suggested, and Follow. The small tag under the name is
 * the profile type the member picked (Supplier, Expert, Community leader ...); the full words are in its title.
 */
export function SuggestedMemberCard({ b, following, back, minisite }: { b: Suggestion; following: boolean; back: string; minisite?: boolean }) {
  const name = b.person_name || b.name;
  const business = b.business_name && b.business_name !== name ? b.business_name : null;
  const place = [b.city, b.province].filter(Boolean).join(", ");
  const photo = mediaUrl(b.avatar_path) ?? mediaUrl(b.logo_url);
  const type = isMemberType(b.member_type) ? b.member_type : null;
  const inner = (
    <>
      <Avatar name={name} src={photo} size={56} />
      <span className="flex max-w-full items-start justify-center gap-1">
        <span className="line-clamp-2 text-sm font-semibold">{name}</span>
        {b.verified && <span className="shrink-0 rounded-full bg-ok-soft px-1.5 text-xs font-bold text-ok" title="Verified business: FLAME PH checked their DTI, SEC or BMBE documents">✓<span className="sr-only"> Verified</span></span>}
      </span>
      {type && <span className="line-clamp-2 max-w-full rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold leading-tight text-primary" title={MEMBER_TYPES[type].label}>
        <span className="sr-only">Profile type: </span>{MEMBER_TYPE_TAGS[type].tag}</span>}
      {business && <span className="line-clamp-2 text-xs font-semibold">{business}</span>}
      {b.sector && <span className="line-clamp-1 text-xs text-muted">{b.sector}</span>}
      {place && <span className="line-clamp-2 text-xs text-muted"><span aria-hidden>📍 </span>{place}</span>}
      {typeof b.followers === "number" && <span className="text-xs text-muted">{followersLabel(b.followers)}</span>}
      {minisite && <span className="rounded-full bg-flame-soft px-2 py-0.5 text-xs font-semibold text-flame-strong">Has a mini-website</span>}
      {b.reason ? <span className="text-xs font-semibold text-primary">{b.reason}</span>
        : Boolean(b.mutual) && <span className="text-xs font-semibold text-primary">{b.mutual} mutual connection{b.mutual === 1 ? "" : "s"}</span>}
    </>
  );
  return (
    <div className="card flex h-full min-w-0 flex-col items-center gap-1.5 p-3 text-center">
      {b.slug ? <Link href={`/members/${b.slug}`} className="flex min-w-0 max-w-full flex-col items-center gap-1.5">{inner}</Link> : <div className="flex min-w-0 max-w-full flex-col items-center gap-1.5">{inner}</div>}
      <div className="mt-auto grid w-full gap-1.5 pt-1">
        <FollowButton memberId={b.owner_id} following={following} back={back} name={name} />
        {/* Message (owner, 14 Dec 2026): open a conversation for an inquiry or an order. Plain form, works before JavaScript. */}
        <form action={startConversation}>
          <input type="hidden" name="member_id" value={b.owner_id} />
          <input type="hidden" name="back" value={back} />
          <button className="btn btn-ghost min-h-11 w-full gap-1.5 border border-line px-3 text-sm font-semibold text-primary" aria-label={`Message ${name} for an inquiry or an order`}>
            <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v11H8l-4 4z" /></svg>
            Message
          </button>
        </form>
      </div>
    </div>
  );
}
