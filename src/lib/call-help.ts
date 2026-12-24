// Phase 7 Step 9 (24 Dec 2026): help when a call can't work in this browser, for example inside the Facebook or
// Messenger app. Plain logic only (no React), so tests can run it.
//
// - We check what the browser can really do (microphone and call support, secure page, online), not its name.
//   The name is only used to pick the right "how to get out" steps.
// - Nothing here asks for the microphone. permissions.query() only reads the current answer, it never pops up.
// - The copied link is the plain chat address: no sign-in, no pass, no message text. Opening it needs the person's
//   own FLAME PH sign-in, and it never starts a call by itself.

export type CallHelpLang = "en" | "fil";
/** Why a call can't start here: the browser can't do calls, the microphone was refused, or there's no internet. */
export type CallBlock = "cant_call" | "mic_denied" | "no_connection";
export type HelpDevice = "android" | "iphone" | "other";

/** What the browser offers. Collected in the page; plain values so tests can pass their own. */
export type CallAbilities = { media: boolean; peer: boolean; secure: boolean; online: boolean; mic: "granted" | "prompt" | "denied" | "unknown" };

/** Read the browser's abilities without asking for anything. */
export async function readAbilities(): Promise<CallAbilities> {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  let mic: CallAbilities["mic"] = "unknown";
  try {
    const p = await nav?.permissions?.query({ name: "microphone" as PermissionName });
    if (p && (p.state === "granted" || p.state === "prompt" || p.state === "denied")) mic = p.state;
  } catch { /* Some browsers can't tell: we find out when the person taps Call. */ }
  return {
    media: Boolean(nav?.mediaDevices?.getUserMedia),
    peer: typeof RTCPeerConnection !== "undefined",
    secure: typeof window !== "undefined" && window.isSecureContext !== false,
    online: nav?.onLine !== false,
    mic,
  };
}

/** Before the microphone is asked: is there a reason the call can't start? No internet comes first. */
export function blockBefore(a: CallAbilities): CallBlock | null {
  if (!a.online) return "no_connection";
  if (!a.media || !a.peer || !a.secure) return "cant_call";
  if (a.mic === "denied") return "mic_denied";
  return null;
}

/**
 * After the microphone was asked and refused. Inside Facebook or Messenger the app itself often refuses without
 * ever asking the person, so there "open in Chrome or Safari" is the help that works. Elsewhere the person (or a
 * setting) said no. Other microphone problems (none found, busy) keep their own short note: null.
 */
export function blockAfterMic(err: unknown, inApp: boolean): CallBlock | null {
  const name = (err as { name?: string } | null)?.name ?? "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") return inApp ? "cant_call" : "mic_denied";
  if (name === "TypeError" || name === "NotSupportedError") return "cant_call";
  return null;
}

/** An error from the database call that means the internet dropped (not a "no" from our rules). */
export const isNetworkError = (message: string | null | undefined) => /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(message ?? "");

/** In an app's own browser (Facebook, Messenger, Instagram…)? Only used to pick the right steps, never to decide. */
export const isInAppBrowser = (ua: string) => /FBAN|FBAV|FB_IAB|FB4A|FBIOS|Messenger|Instagram|Line\/|TikTok|musical_ly/i.test(ua);

export function helpDevice(ua: string, touchPoints = 0): HelpDevice {
  if (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return "iphone";
  if (/android/i.test(ua)) return "android";
  return "other";
}

const CHAT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The link to copy: just this chat's address on this site. Nothing else (no ?answer, no pass, no names). */
export function chatLink(origin: string, conversationId: string): string {
  const base = new URL(origin);
  if (!CHAT_ID.test(conversationId)) throw new Error("not a chat id");
  return `${base.protocol}//${base.host}/messages/${conversationId.toLowerCase()}`;
}

/**
 * "Open FLAME PH CHAT": the same link, asked to open in the phone's normal browser. Android: a Chrome link that
 * falls back to the plain page if Chrome isn't there. iPhone: Safari's own link (newer iPhones). Others: the plain
 * link in a new tab. Only ever used when the person taps the button: we never redirect by ourselves.
 */
export function openInBrowserHref(device: HelpDevice, link: string): string {
  const u = new URL(link);
  if (device === "android") return `intent://${u.host}${u.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(link)};end`;
  if (device === "iphone") return `x-safari-https://${u.host}${u.pathname}`;
  return link;
}

export const HELP_WORDS = {
  en: {
    "title.cant_call": "Calls can't work in this browser",
    "lead.cant_call": "For a better voice call, open FLAME PH CHAT in Chrome or Safari.",
    "title.mic_denied": "The microphone is turned off for FLAME PH",
    "lead.mic_denied": "Turn the microphone on for this site, then tap Call again.",
    "title.no_connection": "No internet connection",
    "lead.no_connection": "Check your Wi-Fi or mobile data, then tap Call again. Your messages will send when you're back online.",
    open: "Open FLAME PH CHAT",
    copy: "Copy link",
    copied: "Copied. Ready to Paste to Browser",
    copy_manual: "Press and hold the link above, then Copy.",
    messenger_title: "Or use the app's menu",
    "messenger.1": "Tap ⋯ (or ⋮) at the top right of this screen.",
    "messenger.2": "Tap \"Open in browser\" (it may say Open in Chrome or Open in Safari).",
    "messenger.3": "Sign in if asked. The same chat opens. Tap Call there.",
    "mic.android.1": "Tap the lock or ⋮ next to the web address.",
    "mic.android.2": "Tap Permissions (or Site settings), then Microphone, then Allow.",
    "mic.iphone.1": "Tap \"aA\" next to the web address, then Website Settings.",
    "mic.iphone.2": "Set Microphone to Allow.",
    "mic.other.1": "Click the lock next to the web address.",
    "mic.other.2": "Set Microphone to Allow, then reload the page.",
    retry: "Try again",
    keep: "Continue messaging",
    lang: "Filipino",
    safe: "The link opens this chat only. It has no password and never starts a call by itself.",
  },
  fil: {
    "title.cant_call": "Hindi gumagana ang tawag sa browser na ito",
    "lead.cant_call": "Para mas maayos ang inyong voice call, buksan ang FLAME PH CHAT sa Chrome o Safari.",
    "title.mic_denied": "Naka-off ang mikropono para sa FLAME PH",
    "lead.mic_denied": "I-on ang mikropono para sa site na ito, tapos i-tap ulit ang Call.",
    "title.no_connection": "Walang internet",
    "lead.no_connection": "I-check ang Wi-Fi o mobile data, tapos i-tap ulit ang Call. Maipapadala ang mga mensahe pagbalik ng internet.",
    open: "Buksan ang FLAME PH CHAT",
    copy: "Kopyahin ang link",
    copied: "Copied. Ready to Paste to Browser",
    copy_manual: "Pindutin nang matagal ang link sa itaas, tapos Copy.",
    messenger_title: "O gamitin ang menu ng app",
    "messenger.1": "I-tap ang ⋯ (o ⋮) sa kanang itaas ng screen.",
    "messenger.2": "I-tap ang \"Open in browser\" (puwedeng Open in Chrome o Open in Safari).",
    "messenger.3": "Mag-sign in kung hihingin. Bubukas ang parehong chat. I-tap doon ang Call.",
    "mic.android.1": "I-tap ang kandado o ⋮ sa tabi ng web address.",
    "mic.android.2": "I-tap ang Permissions (o Site settings), tapos Microphone, tapos Allow.",
    "mic.iphone.1": "I-tap ang \"aA\" sa tabi ng web address, tapos Website Settings.",
    "mic.iphone.2": "Gawing Allow ang Microphone.",
    "mic.other.1": "I-click ang kandado sa tabi ng web address.",
    "mic.other.2": "Gawing Allow ang Microphone, tapos i-reload ang page.",
    retry: "Subukan ulit",
    keep: "Ituloy ang pag-message",
    lang: "English",
    safe: "Ang link ay para lang sa chat na ito. Walang password at hindi kusang tatawag.",
  },
} as const satisfies Record<CallHelpLang, Record<string, string>>;
export type HelpKey = keyof (typeof HELP_WORDS)["en"];

/** The chat language as the card's language: Taglish and Bisaya readers get Filipino, everyone else English. */
export const helpLang = (chatLang: string | undefined): CallHelpLang => (chatLang === "fil" || chatLang === "ceb" ? "fil" : "en");

export const helpT = (lang: CallHelpLang) => (k: HelpKey): string => HELP_WORDS[lang][k] ?? HELP_WORDS.en[k];

/** The microphone steps for this phone. */
export const micSteps = (device: HelpDevice): HelpKey[] =>
  device === "android" ? ["mic.android.1", "mic.android.2"] : device === "iphone" ? ["mic.iphone.1", "mic.iphone.2"] : ["mic.other.1", "mic.other.2"];
