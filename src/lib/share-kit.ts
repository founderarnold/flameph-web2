// One way to share, everywhere on flameph.org (step 3 of the share links review, owner GO 28 Dec 2026). Plain rules
// only, no imports, so the browser and the tests can both use them. The screen itself is src/components/share/ShareSheet.tsx.

/** A ready caption. "own" is a caption the page wrote itself (a post, a business page), in one language only. */
export type Caption = { lang: "tl" | "en" | "own"; text: string };
export const CAPTION_LABEL: Record<Caption["lang"], string> = { tl: "Taglish", en: "English", own: "Caption" };

export type ShareTarget = { key: "messenger" | "facebook" | "viber" | "sms" | "whatsapp" | "telegram" | "email"; label: string; href: string; more?: true };

/** The caption with the link under it, for apps that take one text. */
export const withLink = (text: string | undefined, url: string) => (text ? `${text}\n\n${url}` : url);

export const isPhone = (userAgent: string, touchPoints = 0) => /android|iphone|ipad|ipod/i.test(userAgent) || (touchPoints > 1 && /macintosh/i.test(userAgent));

/**
 * The apps to offer. Messenger and SMS are shown only where they work: on a phone, or (Messenger) on a computer when the
 * site has a Facebook app id. Facebook is always its own button, so no button opens something other than its name.
 */
export function shareTargets({ url, text, title, phone, fbAppId }: { url: string; text?: string; title: string; phone: boolean; fbAppId?: string }): ShareTarget[] {
  const enc = encodeURIComponent(url);
  const full = encodeURIComponent(withLink(text, url));
  const list: (ShareTarget | false)[] = [
    phone ? { key: "messenger", label: "Messenger", href: `fb-messenger://share/?link=${enc}` }
      : !!fbAppId && { key: "messenger", label: "Messenger", href: `https://www.facebook.com/dialog/send?app_id=${fbAppId}&link=${enc}&redirect_uri=${enc}` },
    { key: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc}` },
    { key: "viber", label: "Viber", href: `viber://forward?text=${full}` },
    // "sms:?&body=" works on both Android and iPhone.
    phone && { key: "sms", label: "SMS", href: `sms:?&body=${full}` },
    { key: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${full}`, more: true },
    { key: "telegram", label: "Telegram", href: `https://t.me/share/url?url=${enc}${text ? `&text=${encodeURIComponent(text)}` : ""}`, more: true },
    { key: "email", label: "Email", href: `mailto:?subject=${encodeURIComponent(title)}&body=${full}`, more: true },
  ];
  return list.filter((t): t is ShareTarget => Boolean(t));
}

/** The member's own invite link (their member code credits them when a friend joins), or the plain site for visitors. */
export function shareLinkFor(origin: string, code?: string | null) {
  return code && /^FP-\d{1,10}$/i.test(code) ? `${origin}/join?ref=${code.toUpperCase()}` : `${origin}/`;
}

/**
 * Ready invite captions. The Taglish wording is the owner's (28 Dec 2026); English says the same. With a member's code
 * they also say, honestly, that the member may earn points.
 */
export function inviteCaptions(earns: boolean): Caption[] {
  return [
    { lang: "tl", text: `Uy! Share ko lang—Ready ka na bang palakihin ang negosyo o i-level up ang career mo? Join me sa FLAME PH—completely FREE! Connect with fellow Filipino entrepreneurs, MSMEs and professionals, at i-unlock ang iyong Member IDs, may free micro-website ka na para sa negosyo mo or professional profile, access sa MarketplacePH & Negosyo Depot, free trainings, at FLAME Share & Earn opportunities. Malaking tulong para lumakas ang benta at career!${earns ? "\n\n(Note: I may earn FLAME PH points kapag sumali ka, at pwede ka rin mag-earn ng points by sharing your own link once member ka na! Points are not money.)" : ""}` },
    { lang: "en", text: `Hey! Just sharing: are you ready to grow your business or level up your career? Join me on FLAME PH, it's completely FREE! Connect with fellow Filipino entrepreneurs, MSMEs and professionals, and unlock your Member IDs, a free micro-website for your business or professional profile, access to MarketplacePH & Negosyo Depot, free trainings, and FLAME Share & Earn opportunities. A big help for better sales and a stronger career!${earns ? "\n\n(Note: I may earn FLAME PH points when you join, and you can earn points too by sharing your own link once you're a member! Points are not money.)" : ""}` },
  ];
}

/** The ready thank-you to a friend who joined (owner's wording, 28 Dec 2026), with the address of their own links page. */
export const thankYouText = (points: number) =>
  `Hi! Thank you for the ${points} points I earned by joining flameph.org! You can now earn ${points} points too by sharing your own "Invite a friend" link.\n\nhttps://www.flameph.org/account/links`;

/**
 * Copy text. True only when it really copied. Older in-app browsers (Facebook, Messenger) refuse the modern way, so the
 * second try copies from a hidden box, placed inside the open sheet because the page behind it can't be selected.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* try the older way */ }
  try {
    const open = document.querySelectorAll("dialog[open]");
    const t = document.createElement("textarea");
    t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    (open[open.length - 1] ?? document.body).appendChild(t);
    t.select(); t.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  } catch { return false; }
}
