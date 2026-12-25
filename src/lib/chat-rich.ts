// A richer chat, like the top messengers (owner, 25 Dec 2026: "check Messenger, WhatsApp, Telegram, Viber, WeChat,
// KakaoTalk and make chat.flameph.org richer"). Pure helpers, so the screen and the tests use the same rules.
// Nothing here changes the database: backgrounds and recent emoji are kept on this phone only.

/** At most this many emoji in a message for it to show big, without a bubble (Messenger, WhatsApp, Telegram). */
export const BIG_EMOJI_MAX = 3;

// One emoji "picture": a pictographic character with its skin tone, variation and zero-width-joiner parts, or a flag.
// Built from a string so the TypeScript target (ES2017) accepts the Unicode classes; every browser we support has them.
const EMOJI_RE = new RegExp("(?:\\p{Regional_Indicator}{2}|[#*0-9]\\uFE0F?\\u20E3|\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})?(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})?)*)", "gu");

/** How many emoji the text is made of (1 to BIG_EMOJI_MAX), or 0 when it has anything else in it. */
export function bigEmojiCount(text: string | null | undefined): number {
  const s = (text ?? "").trim();
  if (!s || s.length > 40) return 0;
  const found = s.match(EMOJI_RE) ?? [];
  if (!found.length || found.length > BIG_EMOJI_MAX) return 0;
  return s.replace(EMOJI_RE, "").replace(/\s+/g, "") === "" ? found.length : 0;
}

export type TextPart = { kind: "text"; text: string } | { kind: "link"; text: string; href: string };

// Web links only (http, https, or starting with www.). Nothing else (no javascript:, no mailto:) is ever made a link.
const LINK_RE = /\b((?:https?:\/\/|www\.)[^\s<>"']+)/gi;
const TRAILING = /[).,!?;:'"\]]+$/;

/** Split a message into plain text and tap-able web links. */
export function linkParts(text: string): TextPart[] {
  const out: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    let raw = m[1];
    // A full stop or bracket right after a link belongs to the sentence, not to the link.
    const tail = raw.match(TRAILING)?.[0] ?? "";
    if (tail && !(tail.startsWith(")") && raw.includes("("))) raw = raw.slice(0, raw.length - tail.length);
    const start = m.index ?? 0;
    if (start > last) out.push({ kind: "text", text: text.slice(last, start) });
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let ok = false;
    try { const u = new URL(href); ok = (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes("."); } catch { ok = false; }
    out.push(ok ? { kind: "link", text: raw, href } : { kind: "text", text: raw });
    last = start + raw.length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out.length ? out : [{ kind: "text", text }];
}

/** Chat backgrounds (Telegram, Viber, KakaoTalk). Kept per chat on this phone only. */
export const WALLPAPERS = [
  { id: "plain", name: "Plain" },
  { id: "flame", name: "FLAME warm" },
  { id: "sky", name: "Sky" },
  { id: "leaf", name: "Leaf" },
  { id: "night", name: "Night" },
] as const;
export type WallpaperId = (typeof WALLPAPERS)[number]["id"];
const WALL_KEY = (chat: string) => `flame_chat_wall_${chat}`;
const WALL_ALL = "flame_chat_wall";

export const isWallpaper = (v: unknown): v is WallpaperId => WALLPAPERS.some((w) => w.id === v);

/** This chat's background: its own choice, else the one picked for all chats, else FLAME warm. */
export function readWallpaper(chat: string): WallpaperId {
  try {
    const own = localStorage.getItem(WALL_KEY(chat));
    if (isWallpaper(own)) return own;
    const all = localStorage.getItem(WALL_ALL);
    if (isWallpaper(all)) return all;
  } catch { /* private mode */ }
  return "flame";
}
export function saveWallpaper(chat: string, id: WallpaperId, everyChat: boolean) {
  try {
    if (everyChat) { localStorage.setItem(WALL_ALL, id); localStorage.removeItem(WALL_KEY(chat)); }
    else localStorage.setItem(WALL_KEY(chat), id);
  } catch { /* private mode */ }
}

/** The emoji panel in the write box (WhatsApp, Viber, KakaoTalk): popular ones, grouped, with your recent ones first. */
export const EMOJI_GROUPS: { name: string; list: string[] }[] = [
  { name: "Smileys", list: ["😀", "😁", "😂", "🤣", "😊", "😍", "🥰", "😘", "😎", "🤩", "🥳", "😇", "🙂", "😉", "😋", "🤗", "🤔", "😴", "😅", "😬", "😢", "😭", "😡", "😱", "🥺", "🙄", "😮", "🤭"] },
  { name: "Hands", list: ["👍", "👎", "👌", "✌️", "🤞", "🙏", "👏", "🙌", "💪", "🤝", "👋", "☝️", "👉", "🫶"] },
  { name: "Hearts", list: ["❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "💯", "✨", "🔥", "⭐", "🎉", "🎊"] },
  { name: "Business", list: ["💰", "💵", "📈", "📊", "🛒", "🏪", "📦", "🚚", "🧾", "📝", "📅", "⏰", "📞", "✅", "❌", "📍"] },
  { name: "Food", list: ["🍕", "🍔", "🍟", "🍗", "🍜", "🍚", "🍞", "🍰", "☕", "🧋", "🥤", "🍺", "🥭", "🍌"] },
  { name: "Philippines", list: ["🇵🇭", "🌴", "🏝️", "🌊", "☀️", "🌧️", "🛺", "⛪", "🎄", "🥥"] },
];
const RECENT_KEY = "flame_chat_recent_emoji";
export const RECENT_MAX = 16;
export function readRecentEmoji(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, RECENT_MAX) : []; } catch { return []; }
}
/** Put this emoji first in the recent list (no repeats). Returns the new list. */
export function addRecentEmoji(list: string[], e: string): string[] {
  const next = [e, ...list.filter((x) => x !== e)].slice(0, RECENT_MAX);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  return next;
}

/** Insert text at the cursor of a text box value. Returns the new value and where the cursor goes. */
export function insertAt(value: string, start: number, end: number, add: string): { value: string; cursor: number } {
  const a = Math.max(0, Math.min(start, value.length)), b = Math.max(a, Math.min(end, value.length));
  return { value: value.slice(0, a) + add + value.slice(b), cursor: a + add.length };
}

/** Swipe to reply (WhatsApp, Telegram): how far a finger must slide right, in pixels, and the most the bubble moves. */
export const SWIPE_REPLY_PX = 56;
export const SWIPE_MAX_PX = 80;
/** Double tap for a heart (Messenger, Instagram): two taps this close together, in milliseconds. */
export const DOUBLE_TAP_MS = 320;
export const DOUBLE_TAP_EMOJI = "❤️";

/** "Message instead" lines on an incoming call you can't take (WhatsApp, Telegram, iPhone). */
export const CALL_QUICK_LINES = [
  "Can't talk now. I'll call you back.",
  "I'm in a meeting. Please message me.",
  "I'm driving. I'll call you later.",
  "Can you send it as a message?",
] as const;

/** Voice note speeds (WhatsApp, Telegram). */
export const VOICE_SPEEDS = [1, 1.5, 2] as const;
export const nextSpeed = (s: number) => VOICE_SPEEDS[(VOICE_SPEEDS.indexOf(s as (typeof VOICE_SPEEDS)[number]) + 1) % VOICE_SPEEDS.length];
