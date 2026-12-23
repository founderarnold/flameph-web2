// Member-to-member messages: plain-word errors and small helpers shared by the pages, actions and tests.
// The database (0021_messenger.sql) enforces every rule: only the two members can read a conversation, and sending
// checks sign-in, active account, moderator mute, block (either way), the keyword filter and the rate limits.

export const MESSAGE_MAX = 2000;

export const MSG_ERRORS: Record<string, string> = {
  new_account_conversation_limit: "New accounts can start a few conversations a day (3 on the first day, 10 a day in the first week). Please try again tomorrow.",
  new_account_message_limit: "New accounts can send 50 messages on their first day. You can send more tomorrow.",
  new_account_links: "New accounts can't send links on their first day. Please send it without the link, or try again tomorrow.",
  blocked: "You can't message this member. One of you has blocked the other.",
  moderator_mute: "A moderator paused your posting and messaging for a while. See Notices in your account.",
  not_active_member: "Your account can't send messages right now.",
  not_available: "This member's account isn't active, so they can't get messages.",
  blocked_words: "Your message has words FLAME PH doesn't allow. Please change it and try again.",
  message_rate_limit: "You're sending messages very fast. Please wait a few minutes.",
  new_conversation_limit: "You've started many new conversations today. Please try again tomorrow, or reply in an existing one.",
  empty: "Please write a message first.",
  not_found: "We couldn't find that conversation or member.",
  unavailable: "Messages open after FLAME PH finishes a database update. Please try again later.",
  failed: "Your message didn't send. Please try again.",
  edit_too_late: "Messages can be edited for 15 minutes after sending. You can still remove it, or send a new message.",
  under_review: "This message was reported, so it stays while a moderator checks it.",
  attachment_missing: "That file didn't upload. Please attach it again.",
  file_type: "Please send a photo (JPG, PNG, WEBP, HEIC), a PDF or a voice note.",
  file_too_big: "That file is over 10 MB. Please send a smaller one.",
  mic_blocked: "Please allow the microphone for FLAME PH in your browser settings to record a voice note.",
  feature_paused: "This part of chat is paused for a short while. Text messages still send.",
};
export const msgErrorCode = (message?: string | null) => {
  const m = message ?? "";
  if (/direct_messages_body_check/.test(m)) return "empty";
  // Longest first, so "blocked_words" is not read as "blocked".
  return Object.keys(MSG_ERRORS).sort((a, b) => b.length - a.length).find((k) => m.includes(k)) ?? (/schema cache|does not exist|function public\.|Could not find/.test(m) ? "unavailable" : "failed");
};

/** Message columns the chat screen reads (0066), and with replies, edits and files once 0068 is on the database. */
export const LIVE_COLS = "id, sender_id, body, created_at, hidden_at, client_id";
export const LIVE_COLS_V3 = `${LIVE_COLS}, reply_to, edited_at, removed_at, attachment_path, attachment_kind, attachment_name, attachment_size, attachment_seconds`;

export type Conversation = {
  id: string; member_a: string; member_b: string; created_at: string;
  last_message_at: string | null; last_sender_id: string | null; last_preview: string | null;
  a_read_at: string | null; b_read_at: string | null; started_by?: string | null;
};

/** Per-member switches for a chat (0068). */
export type ChatSetting = { conversation_id: string; pinned_at: string | null; muted: boolean; archived_at: string | null; accepted_at: string | null };

/**
 * Message requests (0068): a chat the OTHER member started, that I haven't accepted or answered, with someone who isn't
 * my friend, waits in Requests instead of the main list. Chats from before 0068 were all marked accepted.
 */
export function isRequest(c: Pick<Conversation, "started_by">, me: string, setting: ChatSetting | undefined, isFriend: boolean): boolean {
  if (!c.started_by || c.started_by === me || isFriend) return false;
  return !setting?.accepted_at;
}

export const otherMember = (c: Pick<Conversation, "member_a" | "member_b">, me: string) => (c.member_a === me ? c.member_b : c.member_a);
export const myReadAt = (c: Conversation, me: string) => (c.member_a === me ? c.a_read_at : c.b_read_at);
export const theirReadAt = (c: Conversation, me: string) => (c.member_a === me ? c.b_read_at : c.a_read_at);

/** True when the newest message is from the other member and arrived after I last opened the conversation. */
export function hasUnread(c: Conversation, me: string): boolean {
  if (!c.last_message_at || !c.last_sender_id || c.last_sender_id === me) return false;
  const read = myReadAt(c, me);
  return !read || new Date(c.last_message_at) > new Date(read);
}

/** Short time for lists: "3:05 PM" today, "Mon" this week, else "Nov 3". Manila time. */
export function shortTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const tz = "Asia/Manila";
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: tz });
  if (day(d) === day(now)) return d.toLocaleTimeString("en-PH", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString("en-PH", { timeZone: tz, weekday: "short" });
  return d.toLocaleDateString("en-PH", { timeZone: tz, month: "short", day: "numeric" });
}

/** Ready starts for a message (owner, 14 Dec 2026): ask about a product or service, or place an order. */
export type MessageTopic = "inquiry" | "order" | "hello";
export const isTopic = (v: unknown): v is MessageTopic => v === "inquiry" || v === "order" || v === "hello";
export const TOPICS: Record<MessageTopic, { label: string; icon: string }> = {
  inquiry: { label: "Ask a question", icon: "❓" },
  order: { label: "Place an order", icon: "🛒" },
  hello: { label: "Say hello", icon: "👋" },
};

/** The text that fills the message box for a topic. The member edits it before sending; nothing is sent by itself. */
export function topicText(topic: MessageTopic, name: string): string {
  const first = name.trim().split(/\s+/)[0] || "there";
  if (topic === "order") {
    return `Hi ${first}! I'd like to order:\n- Item: \n- Quantity: \n- Delivery or pick-up (where): \n- Needed by (date): \nPlease confirm the price, availability and how to pay. Thank you!`;
  }
  if (topic === "inquiry") {
    return `Hi ${first}! I'd like to ask about your products or services. Could you share the price, minimum order and delivery to my area? Thank you!`;
  }
  return `Hi ${first}! I saw your profile on FLAME PH and would like to connect.`;
}
