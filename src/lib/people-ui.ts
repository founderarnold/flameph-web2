// Words and tabs for the Friends pages and member cards (no database, safe to test).

export type FriendState = "none" | "friends" | "sent" | "received";

/** The Friends page tabs, in the order of the Facebook Friends menu members already know. */
export const FRIEND_TABS = [
  { key: "home", label: "Home", short: "Home" },
  { key: "requests", label: "Friend requests", short: "Requests" },
  { key: "suggestions", label: "People you may know", short: "Suggestions" },
  { key: "all", label: "All friends", short: "Your friends" },
  { key: "followers", label: "Followers", short: "Followers" },
  { key: "following", label: "Following", short: "Following" },
  { key: "privacy", label: "Muted and blocked", short: "Muted and blocked" },
] as const;
export type FriendTab = (typeof FRIEND_TABS)[number]["key"];
export const isFriendTab = (v: unknown): v is FriendTab => FRIEND_TABS.some((t) => t.key === v);

/**
 * How the viewer and a member are connected, in a few words. Friend = both agreed (two-way). Follower = one-way, no
 * approval: they see your public posts. Shown under names so members can tell the two apart at a glance.
 */
export function connectionLabel(c: { friend?: FriendState; following?: boolean; followsYou?: boolean }): string | null {
  if (c.friend === "friends") return "Friends";
  if (c.friend === "received") return "Wants to be your friend";
  if (c.friend === "sent") return "Friend request sent";
  if (c.following && c.followsYou) return "You follow each other";
  if (c.followsYou) return "Follows you";
  if (c.following) return "You follow them";
  return null;
}

export const mutualLabel = (n: number) => (n > 0 ? `${n.toLocaleString("en-PH")} mutual friend${n === 1 ? "" : "s"}` : null);

export const countLabel = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-PH")} ${n === 1 ? one : many}`;

/** Paid membership tier words for a card (Free shows nothing). */
export const TIER_WORDS: Record<string, string> = { starter: "Starter member", micro: "Micro member", neo: "Neo member", pro: "Pro member", champion: "Champion member" };
