"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Initials } from "@/components/ui";
import { storyHref, type StoryGroup } from "@/lib/stories";
import { openStories, storyViewer } from "./open-stories";

const card = "relative block h-48 w-28 shrink-0 snap-start overflow-hidden rounded-xl border border-line bg-bg-soft shadow-sm sm:h-56 sm:w-32";

/**
 * The Stories row (owner, 16 Dec 2026; full screen 22 Dec 2026). Create story first, then the member's own stories,
 * then other members'. A tap opens the stories full screen, like Facebook's, instead of the post. Before the page's
 * script loads, each story is a plain link to the same full-screen page (/stories/<post>).
 * The ring is FLAME orange while a member has stories this phone hasn't opened yet, and grey once all are seen.
 */
export function StoriesRow({ me, groups }: { me: { name: string; avatar: string | null }; groups: StoryGroup[] }) {
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const refresh = () => {
    const v = storyViewer();
    if (v) setSeen(Object.fromEntries(groups.map((g) => [g.key, v.allSeen(g.items.map((i) => i.id))])));
  };
  // Seen rings come from this device only, after the page has loaded.
  useEffect(refresh, [groups]);

  const open = (e: React.MouseEvent, n: number) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    // Start at the first story not seen yet, like Facebook.
    const v = storyViewer();
    const first = Math.max(0, groups[n].items.findIndex((i) => !v?.seen(i.id)));
    if (openStories(groups, n, first, { onClose: refresh })) e.preventDefault();
  };

  return (
    <ul className="flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      <li>
        <Link href="/new-post?story=1#post-photos" prefetch={false} data-story="create" className={card}>
          <span className="block h-[68%] overflow-hidden bg-gradient-to-br from-primary-soft to-flame-soft">
            {me.avatar
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={me.avatar} alt="" className="h-full w-full object-cover" />
              : <span className="grid h-full place-items-center"><Initials name={me.name || "Me"} size={56} /></span>}
          </span>
          <span aria-hidden className="absolute left-1/2 top-[68%] grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-card bg-primary text-2xl font-bold leading-none text-white">+</span>
          <span className="absolute inset-x-0 bottom-2 text-center text-[13px] font-bold leading-tight">Create story</span>
        </Link>
      </li>
      {groups.map((g, n) => {
        const last = g.items[g.items.length - 1];
        const done = seen[g.key];
        const label = `${g.own ? "Your story" : `Story from ${g.name}`}, ${g.items.length} ${g.items.length === 1 ? "story" : "stories"}${done ? ", seen" : ""}`;
        return (
          <li key={g.key}>
            <a href={storyHref(g.items[0].postId)} onClick={(e) => open(e, n)} data-story={g.own ? "own" : "member"} data-seen={done ? "1" : undefined} aria-label={label} className={`${card} bg-black`}>
              {last.picture
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={last.picture} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                : last.video && <video src={`${last.video}#t=0.5`} muted playsInline preload="metadata" aria-hidden className="h-full w-full object-cover" />}
              <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/70" />
              <span aria-hidden className={`absolute left-2 top-2 rounded-full p-[3px] ${done ? "bg-white/60" : "bg-[conic-gradient(#ff6a00,#ffb000,#1e66f5,#ff6a00)]"}`}>
                {g.avatar
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={g.avatar} alt="" className="h-9 w-9 rounded-full border-2 border-black object-cover" />
                  : <span className="grid h-9 w-9 place-items-center rounded-full border-2 border-black bg-primary text-sm font-bold text-white">{g.name.charAt(0).toUpperCase()}</span>}
              </span>
              {g.items.length > 1 && <span aria-hidden className="absolute right-2 top-2 rounded-full bg-black/60 px-1.5 text-[11px] font-bold text-white">{g.items.length}</span>}
              {last.sound && <span aria-hidden className="absolute right-2 top-8 rounded-full bg-black/60 px-1.5 text-[11px] text-white">♪</span>}
              <span aria-hidden className="absolute inset-x-2 bottom-2 line-clamp-2 text-[13px] font-bold leading-tight text-white">{g.own ? "Your story" : g.name}</span>
            </a>
          </li>
        );
      })}
      {groups.filter((g) => !g.own).length === 0 && (
        <li className="flex h-48 w-44 shrink-0 items-center rounded-xl border border-dashed border-line p-3 text-sm text-muted sm:h-56">
          Photo and video posts from members show here as stories. Be the first: tap Create story.
        </li>
      )}
    </ul>
  );
}
