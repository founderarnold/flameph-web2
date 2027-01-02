// Phase 7 Step 10 (24 Dec 2026): "Message" and "Call" links from MarketplacePH, NegosyoDepot and Manager's Pizza open
// the FLAME PH chat with the same person (database update 0079, start_linked_chat). Plain logic, no imports from the
// server, so tests and the partner sites' copies can use it.
//
// A link carries only the site's name and the site's own chat id (the same "ref" the site already sends to the
// one-inbox list). No names, no message text, no passes. Opening it needs the person's own FLAME PH sign-in, and only
// the two people in that chat get anywhere. A Call link only gets the chat ready: the person taps Call themselves.

export const LINK_SOURCES = ["marketplaceph", "managerspizza", "negosyodepot", "wecare"] as const;
export type LinkSource = (typeof LINK_SOURCES)[number];
const REF = /^[A-Za-z0-9:_-]{8,100}$/;

export const isLinkSource = (v: unknown): v is LinkSource => typeof v === "string" && (LINK_SOURCES as readonly string[]).includes(v);
export const isLinkRef = (v: unknown): v is string => typeof v === "string" && REF.test(v);

/** The FLAME PH page a partner site links to. */
export function partnerLinkPath(source: LinkSource, ref: string, call = false): string {
  if (!isLinkSource(source) || !isLinkRef(ref)) throw new Error("bad link");
  return `/messages/link/${source}/${encodeURIComponent(ref)}${call ? "?call=1" : ""}`;
}

/** Why the link couldn't open a FLAME PH chat, in plain words. */
export type LinkProblem = "off" | "not_in_chat" | "no_partner" | "blocked" | "not_found" | "limit" | "not_active" | "failed";
export function linkProblem(message: string | null | undefined): LinkProblem {
  const m = message ?? "";
  if (m.includes("not_in_chat")) return "not_in_chat";
  if (m.includes("no_partner")) return "no_partner";
  if (m.includes("blocked")) return "blocked";
  if (m.includes("not_found")) return "not_found";
  if (m.includes("new_conversation_limit")) return "limit";
  if (m.includes("not_active_member") || m.includes("moderator_mute")) return "not_active";
  return "failed";
}
export const LINK_PROBLEM_TEXT: Record<LinkProblem, string> = {
  off: "This isn't switched on yet. Your chat on the other site still works.",
  not_in_chat: "We couldn't find this chat in your FLAME PH Messages yet. Open it on the other site once while signed in with FLAME PH, then try again.",
  no_partner: "This chat is with a team or with someone who doesn't use FLAME PH yet, so it can only continue on the other site.",
  blocked: "You can't message this person.",
  not_found: "This member isn't available on FLAME PH right now.",
  limit: "You've started many new chats today. Please try again tomorrow.",
  not_active: "Your FLAME PH account can't start new chats right now.",
  failed: "Something went wrong. Your chat on the other site still works.",
};

/** A partner site's chat page path for the "Back to …" button: only the site's own chat pages (see CHAT_PATHS). */
export const LINK_SITE_NAMES: Record<LinkSource, string> = { marketplaceph: "MarketplacePH", managerspizza: "Manager's Pizza", negosyodepot: "NegosyoDepot", wecare: "FLAME PH WeCare" };
