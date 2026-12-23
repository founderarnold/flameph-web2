// "What's new in FLAME PH" on the signed-in Home (owner, 22 Dec 2026): short notes about new features, new versions and
// changes across the FLAME PH web apps, read like the Negosyo Smarts tips, so members find something new from time to
// time. Fixed content, no database. Add a note at the TOP of the list when something ships (newest first); only list
// what members can use today (nothing still switched off or waiting for approval). Every link is an existing page.

import { goHref } from "./ecosystem";

export type UpdateSite = "flameph" | "marketplaceph" | "negosyodepot" | "managerspizza" | "all";

export type WhatsNew = {
  id: string;
  /** The day it reached members, YYYY-MM-DD (Manila). */
  date: string;
  site: UpdateSite;
  title: string;
  body: string;
  /** One line on how to try it. */
  tryIt?: string;
  href: string;
  cta: string;
  external?: boolean;
};

export const SITES: Record<UpdateSite, { label: string; icon: string }> = {
  all: { label: "All FLAME PH sites", icon: "🔥" },
  flameph: { label: "FLAMEPH.org", icon: "🟠" },
  marketplaceph: { label: "MarketplacePH", icon: "🛒" },
  negosyodepot: { label: "NegosyoDepot", icon: "🏪" },
  managerspizza: { label: "Manager's Pizza", icon: "🍕" },
};

export const WHATS_NEW: WhatsNew[] = [
  { id: "home-new-posts", date: "2026-12-23", site: "flameph", title: "New posts now sit at the top of Home",
    body: "The newest posts from members, and your own, now show right under My FLAME PH. No more scrolling past everything to see what's new.",
    href: "/home#feed-new-h", cta: "See new posts" },
  { id: "story-quick-replies", date: "2026-12-23", site: "flameph", title: "Quick replies on stories answer at once",
    body: "Tap Galing!, Interested! or How much? on a member's story and the reply shows Sending, then Sent. The story waits for you while it sends.",
    href: "/home", cta: "Open stories" },
  { id: "fullscreen-stories", date: "2026-12-22", site: "all", title: "Stories now open full screen",
    body: "Tap a story to see it full screen, like on Facebook. Members can post several stories, add a free background sound, and you can react or reply in chat. The same viewer works on flameph.org, MarketplacePH, NegosyoDepot and Manager's Pizza.",
    tryIt: "Tap Create story at the top of Home and pick a sound.", href: "/new-post?story=1#post-photos", cta: "Create a story" },
  { id: "chat-comforts", date: "2026-12-22", site: "flameph", title: "Messages: photos, replies, reactions and search",
    body: "In Messages you can now send photos and files, reply to one message, react, edit within 15 minutes, remove a message, pin, mute or archive a chat, and search your chats.",
    href: "/messages", cta: "Open Messages" },
  { id: "one-inbox", date: "2026-12-22", site: "all", title: "One inbox for your FLAME PH chats",
    body: "Chats from MarketplacePH, NegosyoDepot and Manager's Pizza now show in flameph.org Messages, with filters for All, Unread, Business and each site. Each site still keeps its own messages.",
    tryIt: "Open Messages and tap Unread.", href: "/messages", cta: "See my chats" },
  { id: "chat-sounds", date: "2026-12-22", site: "all", title: "A sound when a new message arrives",
    body: "FLAME PH's own \"Flame spark\" sound plays for new messages on all four sites. You can mute it on your phone any time.",
    href: "/messages", cta: "Open Messages" },
  { id: "my-flameph-level", date: "2026-12-22", site: "flameph", title: "My FLAME PH card and Level up tasks",
    body: "The top of Home now shows your level, your points this week, how far you are from the next Plus unlock, and quick tasks that earn points.",
    href: "/home", cta: "See my level" },
  { id: "digital-id", date: "2026-12-22", site: "flameph", title: "A new printable digital ID and richer profile",
    body: "Your FLAME PH digital ID now shows your level, photo, headline, member ID and a QR code, and prints at ID-card size. Profiles can add a cover photo, what you offer, what you are looking for and your affiliations.",
    tryIt: "Add a headline and a cover photo in your profile.", href: "/account#member-id", cta: "See my digital ID" },
  { id: "friends-cards", date: "2026-12-22", site: "flameph", title: "Friends page and member business cards",
    body: "Friends now works like Facebook: requests, suggestions, followers and following in one place. Tap any member to open their business card with their listing, mini website and badges.",
    href: "/friends", cta: "Open Friends" },
  { id: "plus-unlocks", date: "2026-12-22", site: "flameph", title: "Your points now unlock Plus extras",
    body: "Calculators Plus at 100 points, Mini website Plus at 300 and FLAME POS Plus at 750 points earned. The basic tools stay free for everyone.",
    href: "/account/rewards", cta: "See my points" },
  { id: "loading-screens", date: "2026-12-22", site: "flameph", title: "Screens show while pages load",
    body: "Tapping a tab or section now shows its screen right away while the page loads, and Back on a business card returns you where you were.",
    href: "/home", cta: "Go to Home" },
  { id: "site-guide", date: "2026-12-21", site: "all", title: "Which site is for you: bulk or retail",
    body: "NegosyoDepot is for B2B and bulk buying (suppliers, franchises, group orders). MarketplacePH is for everyday retail buying and selling. Both use your one FLAME PH account.",
    href: goHref("negosyodepot", "/", "to find suppliers and packages", "/home"), cta: "Visit NegosyoDepot" },
  { id: "instant-reactions", date: "2026-12-21", site: "flameph", title: "Likes and comments save instantly",
    body: "Reacting or commenting on a post no longer reloads Home. Your reaction shows the moment you tap.",
    href: "/home#feed-stream", cta: "React to a post" },
];

/** The newest first (by date, then list order). */
export function whatsNewList(list: WhatsNew[] = WHATS_NEW): WhatsNew[] {
  return list.map((u, n) => ({ u, n })).sort((a, b) => (a.u.date === b.u.date ? a.n - b.n : a.u.date < b.u.date ? 1 : -1)).map((x) => x.u);
}

/** A note is "New" for 14 days from its date. */
export function isFresh(date: string, now = Date.now()) {
  const t = Date.parse(`${date}T00:00:00+08:00`);
  return Number.isFinite(t) && now - t < 14 * 86400000 && now >= t - 86400000;
}

/** "Dec 23, 2026" */
export function updateDay(date: string) {
  const t = Date.parse(`${date}T12:00:00+08:00`);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", day: "numeric", month: "short", year: "numeric" }) : date;
}
