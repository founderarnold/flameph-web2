import Link from "next/link";
import { Avatar } from "@/components/ui";

/**
 * Top of the signed-in Home, like Facebook's (owner, 16 Dec 2026): the member's photo, a "What's your next move?" box (owner wording 18 Dec 2026, was "What's on your mind?") and a
 * photo button. Both open the existing New Post page (the photo button lands on its Photos button).
 */
export function HomeComposer({ name, avatar }: { name: string; avatar: string | null }) {
  return (
    <section aria-label="Create a post" data-home="composer" className="-mx-4 flex items-center gap-2.5 border-b border-line bg-card px-4 py-3 sm:mx-0 sm:rounded-2xl sm:border">
      <Link href="/account/profile" prefetch={false} aria-label="Your profile" className="shrink-0 rounded-full">
        <Avatar name={name || "Me"} src={avatar} size={42} />
      </Link>
      <Link href="/new-post" prefetch={false} data-home-composer="text"
        className="flex min-h-11 min-w-0 flex-1 items-center rounded-full border border-line bg-bg-soft px-4 text-[15px] text-fg/80 hover:bg-line/60">
        <span className="truncate">What&apos;s your next move?</span>
      </Link>
      <Link href="/new-post#post-photos" prefetch={false} data-home-composer="photo" aria-label="Post a photo"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ok hover:bg-bg-soft">
        <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" />
        </svg>
      </Link>
    </section>
  );
}
