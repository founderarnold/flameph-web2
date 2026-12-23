// Group chats and announcement channels (FLAME PH Chat, Phase 4, migration 0070). Plain-word labels, errors and small
// helpers shared by the pages, actions and tests. The database enforces every rule: who may read, write, approve,
// remove or hide, the 256-member limit, the invite link, mentions and reports (see 0070_group_chats.sql).

export const GROUP_MAX = 256;
export const GROUP_NAME_MAX = 80;
export const GROUP_ABOUT_MAX = 300;
export const MENTION_MAX = 20;

export type GroupKind = "chat" | "channel" | "chapter";
export type GroupRole = "owner" | "admin" | "member";
export type NotifyMode = "all" | "mentions" | "off";

/** A row of my_group_chats(). */
export type GroupChat = {
  id: string; kind: GroupKind; name: string; privacy: "open" | "private"; my_role: GroupRole | null; my_status: "active" | "pending";
  notify: NotifyMode; last_message_at: string | null; unread: number; mentioned: boolean; members: number | null;
};

/** A row of group_chat_members(). */
export type GroupMember = { user_id: string; full_name: string; role: GroupRole; status: "active" | "pending"; joined_at: string };

/** Columns of group_messages the chat screen reads. */
export const GROUP_COLS = "id, group_id, sender_id, body, client_id, reply_to, mentions, created_at, edited_at, removed_at, hidden_at";
export type GroupMessage = {
  id: string; group_id: string; sender_id: string; body: string; client_id: string | null; reply_to: string | null; mentions: string[];
  created_at: string; edited_at: string | null; removed_at: string | null; hidden_at: string | null;
};

export const ROLE_LABELS: Record<GroupRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };
export const NOTIFY_LABELS: Record<NotifyMode, { label: string; help: string }> = {
  all: { label: "All messages", help: "A sound and a count for every new message." },
  mentions: { label: "Mentions only", help: "Quiet, unless someone @mentions you." },
  off: { label: "Off", help: "No sound and no alerts. The group still shows new messages when you open it." },
};
export const isNotifyMode = (v: unknown): v is NotifyMode => v === "all" || v === "mentions" || v === "off";

export const kindLabel = (g: Pick<GroupChat, "kind" | "privacy">) =>
  g.kind === "channel" ? "Announcements" : g.kind === "chapter" ? "Chapter group" : g.privacy === "private" ? "Private group" : "Group";
export const kindIcon = (kind: GroupKind) => (kind === "channel" ? "📣" : kind === "chapter" ? "🏛️" : "👥");
export const isAdminRole = (r: GroupRole | null | undefined) => r === "owner" || r === "admin";
/** In a channel only admins write; elsewhere every active member does. */
export const canPost = (kind: GroupKind, role: GroupRole | null | undefined) => Boolean(role) && (kind !== "channel" || isAdminRole(role));

export const GROUP_ERRORS: Record<string, string> = {
  feature_paused: "Group chats are paused for a short while. Your earlier group messages are safe. One-to-one chats still work.",
  not_active_member: "Your account can't use group chats right now.",
  moderator_mute: "A moderator paused your posting and messaging for a while. See Notices in your account.",
  name_length: "Please give the group a name of 2 to 80 letters.",
  blocked_words: "That has words FLAME PH doesn't allow. Please change it and try again.",
  new_group_limit: "You've made 10 groups today. Please try again tomorrow.",
  invite_off: "This invite link is turned off or was replaced. Ask an admin of the group for a new one.",
  group_full: `This group is full (${GROUP_MAX} people). Ask an admin to make room.`,
  admins_only: "Only the group's admins can do that.",
  owner_only: "Only the group's owner can do that.",
  use_leave: "To take yourself out, use Leave group.",
  message_rate_limit: "You're sending messages very fast. Please wait a few minutes.",
  edit_window: "Messages can be edited for 15 minutes after sending. You can still remove it, or send a new message.",
  under_review: "This message was reported, so it stays while a moderator checks it.",
  reply_not_found: "The message you replied to isn't in this group any more.",
  message_length: "Please write 1 to 2,000 characters.",
  not_found: "You aren't in this group, or it no longer exists.",
  unavailable: "Group chats open after FLAME PH finishes a database update. Please try again later.",
  failed: "That didn't work. Please try again.",
};
export const groupErrorCode = (message?: string | null) => {
  const m = message ?? "";
  if (/group_messages_body_check/.test(m)) return "message_length";
  return Object.keys(GROUP_ERRORS).sort((a, b) => b.length - a.length).find((k) => m.includes(k))
    ?? (/schema cache|does not exist|function public\.|Could not find/.test(m) ? "unavailable" : "failed");
};

/** Clean a group name the way the database checks it. */
export const cleanName = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, GROUP_NAME_MAX);

/**
 * @mentions: the write box puts "@Full Name" in the text when a member is picked from the list. Before sending, the
 * ids of picked members whose "@Name" is still in the text are kept (someone may delete the name again). The database
 * keeps only ids of active members of the group, so a wrong id does nothing.
 */
export function mentionsIn(text: string, picked: { id: string; name: string }[], me?: string): string[] {
  const out: string[] = [];
  for (const p of picked) {
    if (!p.id || p.id === me || out.includes(p.id)) continue;
    if (text.includes(`@${p.name}`)) out.push(p.id);
    if (out.length >= MENTION_MAX) break;
  }
  return out;
}

/** The word being typed after "@" at the cursor, for the member list ("" when not typing a mention). */
export function mentionQuery(text: string, cursor: number): string | null {
  const before = text.slice(0, cursor);
  const m = /(?:^|\s)@([^\s@]{0,30})$/.exec(before);
  return m ? m[1] : null;
}

/** Replace the "@part" being typed with "@Full Name ". Returns the new text and where the cursor goes. */
export function insertMention(text: string, cursor: number, name: string): { text: string; cursor: number } {
  const before = text.slice(0, cursor);
  const at = before.lastIndexOf("@");
  if (at < 0) return { text, cursor };
  const next = `${before.slice(0, at)}@${name} ${text.slice(cursor)}`;
  return { text: next, cursor: at + name.length + 2 };
}

/** Split a message into plain text and @mention pieces (for bold names), using the names of mentioned members. */
export function mentionParts(body: string, names: string[]): { text: string; mention: boolean }[] {
  const list = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!list.length) return [{ text: body, mention: false }];
  const esc = list.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`@(?:${esc.join("|")})`, "g");
  const out: { text: string; mention: boolean }[] = [];
  let last = 0;
  for (const m of body.matchAll(re)) {
    if (m.index! > last) out.push({ text: body.slice(last, m.index), mention: false });
    out.push({ text: m[0], mention: true });
    last = m.index! + m[0].length;
  }
  if (last < body.length) out.push({ text: body.slice(last), mention: false });
  return out;
}

/** The invite link people share. */
export const inviteUrl = (origin: string, code: string) => `${origin.replace(/\/$/, "")}/messages/join/${encodeURIComponent(code)}`;
export const isInviteCode = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{16,40}$/.test(v);
export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Order for the Messages list: unread mentions first, then newest activity. */
export function sortGroups(list: GroupChat[]): GroupChat[] {
  return [...list].sort((a, b) => Number(b.mentioned) - Number(a.mentioned)
    || (b.last_message_at ?? "").localeCompare(a.last_message_at ?? ""));
}
/** What a group adds to the unread count: nothing when off, only mentions when "Mentions only". */
export const groupUnread = (g: GroupChat) => (g.my_status !== "active" || g.notify === "off" ? 0 : g.notify === "mentions" ? (g.mentioned ? 1 : 0) : g.unread);
