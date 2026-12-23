// Story reactions and replies sent from another FLAME PH site (0072, owner 23 Dec 2026: stories on MarketplacePH,
// NegosyoDepot and Manager's Pizza must work like flameph.org's, with no jump to flameph.org).
// Plain rules only (no server imports), so the tests can load this file.

export const STORY_ACTIONS = ["react", "unreact", "reply"] as const;
export type StoryAction = (typeof STORY_ACTIONS)[number];
export const STORY_REACTIONS = ["like", "love", "helpful"] as const;
export const STORY_REPLY_MAX = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StoryActionCall =
  | { ok: true; sub: string; post: string; action: "react"; kind: (typeof STORY_REACTIONS)[number] }
  | { ok: true; sub: string; post: string; action: "unreact" }
  | { ok: true; sub: string; post: string; action: "reply"; text: string }
  | { ok: false; reason: string };

/** Checks the claims of a signed "story-action" call. The story's id may carry ":n" (which photo); only the post counts. */
export function cleanStoryAction(claims: Record<string, unknown>): StoryActionCall {
  const sub = typeof claims.sub === "string" ? claims.sub : "";
  const post = (typeof claims.post === "string" ? claims.post : "").split(":")[0];
  const action = claims.action;
  if (!UUID.test(sub)) return { ok: false, reason: "sub" };
  if (!UUID.test(post)) return { ok: false, reason: "post" };
  if (action === "react") {
    const kind = claims.kind;
    if (!(STORY_REACTIONS as readonly unknown[]).includes(kind)) return { ok: false, reason: "kind" };
    return { ok: true, sub, post, action, kind: kind as (typeof STORY_REACTIONS)[number] };
  }
  if (action === "unreact") return { ok: true, sub, post, action };
  if (action === "reply") {
    const text = typeof claims.text === "string" ? claims.text.replace(/\s+$/g, "").trim().slice(0, STORY_REPLY_MAX) : "";
    if (!text) return { ok: false, reason: "empty" };
    return { ok: true, sub, post, action, text };
  }
  return { ok: false, reason: "action" };
}

/** The database's refusal, as one short code the other site turns into words. */
export function storyActionError(message: string | null | undefined): string {
  const m = message ?? "";
  for (const k of ["blocked_words", "message_rate_limit", "new_conversation_limit", "moderator_mute", "not_active_member", "not_available", "blocked", "not_found", "empty", "bad_action"]) {
    if (m.includes(k)) return k;
  }
  return /schema cache|does not exist|Could not find|site_story_action/.test(m) ? "unavailable" : "failed";
}
