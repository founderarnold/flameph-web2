// One rule for "unread" everywhere (owner, 23 Dec 2026: "users have replied already but the unread messages are still
// up"). The Messages list marks a chat unread when the newest message is from the other side and came after you last
// opened it, so a chat you answered is never unread. The top-bar number counted every single message since you last
// opened a chat instead, including business chats that live in the Team inbox, so it could stay up after you replied
// (for example from another device or from the Team inbox) and never matched the list. Now the top-bar number, the
// phone menu, the "All chats" number on the other sites and the list all count the same thing: chats with something
// new, by the rule below. No imports, so tests can run it.

export type ConvLite = {
  member_a: string; member_b: string;
  last_message_at: string | null; last_sender_id: string | null;
  a_read_at: string | null; b_read_at: string | null;
  /** Business chats (0071): the customer's id; the team answers these from the Team inbox. */
  customer_id?: string | null;
};

/** Same rule as hasUnread() in src/lib/messages.ts: the newest message is theirs and came after I last opened the chat. */
export function convUnread(c: ConvLite, me: string): boolean {
  if (!c.last_message_at || !c.last_sender_id || c.last_sender_id === me) return false;
  const read = c.member_a === me ? c.a_read_at : c.b_read_at;
  return !read || new Date(c.last_message_at) > new Date(read);
}

/**
 * Does this chat show in my Messages list? Business chats are answered from the Team inbox (it has its own count); with
 * the Team inbox switched off (0073) the owner, one of the two members, answers them in Messages as before.
 */
export function shownInMessages(c: ConvLite, me: string, teamOn: boolean): boolean {
  return !c.customer_id || c.customer_id === me || (!teamOn && (c.member_a === me || c.member_b === me));
}

/** The number on the Messages icon: chats in my list with something new, plus other sites' chats with unread messages. */
export function unreadChatTotal(convs: ConvLite[], linkedUnread: number[], me: string, on: { team: boolean; hub: boolean }): number {
  const own = convs.filter((c) => shownInMessages(c, me, on.team) && convUnread(c, me)).length;
  const linked = on.hub ? linkedUnread.filter((n) => Number(n) > 0).length : 0;
  return Math.min(999, own + linked);
}
