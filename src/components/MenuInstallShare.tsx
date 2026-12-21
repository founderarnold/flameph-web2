"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ORG } from "@/lib/site";
import { POINTS } from "@/lib/growth";
import {
  INSTALL_READY, clearInstallPrompt, deviceKind, isStandalone, justInstalled, savedInstallPrompt, type Device, type InstallEvent,
} from "@/lib/install-prompt";

// Two big buttons in the phone menu, right after "Ano ang gusto mong gawin?" (owner, 16 Dec 2026):
//  1. Add FLAME PH to the phone's home screen (Android/Chrome: Chrome's own install box; iPhone/Safari: the steps).
//  2. Copy the FLAME PH link and share it by SMS or Messenger. A member's link carries their code (/join?ref=FP-…),
//     so a friend who joins with it is counted on their Rewards page (the existing invite tracking, 0003), and earns
//     them POINTS.referral points once the friend confirms their email. Opening the link is a normal web address, so it
//     opens in the friend's own browser.

const ShareIcon = () => (
  <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="inline align-[-3px]"><path d="M12 3v12M8 7l4-4 4 4M5 12v8h14v-8" /></svg>
);
const PhoneIcon = () => (
  <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 2h10v20H7zM11 18h2M12 7v6M9 10h6" /></svg>
);
const FriendsIcon = () => (
  <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M19 8v6M16 11h6" /></svg>
);

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="mt-2 space-y-2 text-[15px]">
      {items.map((s, i) => (
        <li key={i} className="flex gap-2"><span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">{i + 1}</span><span>{s}</span></li>
      ))}
    </ol>
  );
}

function InstallPanel() {
  const [device, setDevice] = useState<Device | null>(null);
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [state, setState] = useState<"ready" | "installed" | "already">("ready");

  useEffect(() => {
    setDevice(deviceKind());
    if (isStandalone()) { setState("already"); return; }
    const read = () => { if (justInstalled()) setState("installed"); setEvt(savedInstallPrompt()); };
    read();
    window.addEventListener(INSTALL_READY, read);
    return () => window.removeEventListener(INSTALL_READY, read);
  }, []);

  const install = async () => {
    if (!evt) return;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    clearInstallPrompt(); setEvt(null);
    if (outcome === "accepted") setState("installed");
  };

  if (!device) return null;
  if (state === "already") return <p role="status" className="text-[15px]">FLAME PH is already on your home screen. You&apos;re using it now.</p>;
  if (state === "installed") return <p role="status" className="text-[15px] font-semibold text-ok">Done! Look for the FLAME PH icon on your home screen.</p>;

  return (
    <div data-install-panel={device}>
      <p className="text-sm text-muted">Open FLAME PH in one tap, like an app. Free, no app store, uses very little space.</p>
      {evt ? (
        <button type="button" onClick={install} data-install-now className="btn btn-primary mt-3 min-h-12 w-full">Add to home screen now</button>
      ) : device === "iphone-safari" ? (
        <Steps items={[
          <>Tap the <b>Share</b> button <ShareIcon /> at the bottom of Safari (on iPad it&apos;s at the top).</>,
          <>Scroll down and tap <b>Add to Home Screen</b>.</>,
          <>Tap <b>Add</b>. The FLAME PH icon appears on your home screen.</>,
        ]} />
      ) : device === "iphone-other" ? (
        <Steps items={[
          <>On iPhone, this works in <b>Safari</b>. Open Safari and go to <b>{ORG.url.replace(/^https?:\/\//, "")}</b>.</>,
          <>In Safari, tap <b>Share</b> <ShareIcon />, then <b>Add to Home Screen</b>, then <b>Add</b>.</>,
        ]} />
      ) : device === "inapp" ? (
        <Steps items={[
          <>You opened FLAME PH inside an app (like Messenger or Facebook). Tap the <b>⋮</b> or <b>…</b> menu and choose <b>Open in browser</b> (Chrome or Safari).</>,
          <>Then open this menu again and tap <b>Add FLAMEPH at my phone&apos;s home screen</b>.</>,
        ]} />
      ) : device === "android" ? (
        <Steps items={[
          <>Tap the <b>⋮</b> menu at the top right of Chrome.</>,
          <>Tap <b>Add to Home screen</b> or <b>Install app</b>.</>,
          <>Tap <b>Install</b> or <b>Add</b>. The FLAME PH icon appears on your home screen.</>,
        ]} />
      ) : (
        <Steps items={[
          <>On a computer: in Chrome or Edge, click the <b>install</b> icon at the right end of the address bar, or open the browser menu and choose <b>Install FLAME PH</b>.</>,
          <>On your phone: open {ORG.url.replace(/^https?:\/\//, "")} and tap this button again.</>,
        ]} />
      )}
    </div>
  );
}

/** The link to share: a member's own invite link, or the plain site for visitors. */
export function shareLinkFor(origin: string, code?: string | null) {
  return code && /^FP-\d{1,10}$/i.test(code) ? `${origin}/join?ref=${code.toUpperCase()}` : `${origin}/`;
}

/** Copy, SMS, Messenger and "more apps". Also used on the Rewards page. */
export function ShareInvite({ code, signedIn }: { code?: string | null; signedIn: boolean }) {
  const [origin, setOrigin] = useState(ORG.url);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [mobile, setMobile] = useState(true);
  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === "function");
    setMobile(/android|iphone|ipad|ipod/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1);
  }, []);
  const link = shareLinkFor(origin, code);
  const message = `Sali ka sa FLAME PH, libre! Samahan ng mga negosyante at MSMEs: member ID, business listing, trainings at FLAME AI. Join here: ${link}`;
  const enc = encodeURIComponent(link);
  const fbAppId = process.env.NEXT_PUBLIC_FB_APP_ID;
  // Phones open the Messenger app straight away. On a computer Messenger needs an app id; without one, Facebook's share box.
  const messenger = mobile ? `fb-messenger://share/?link=${enc}`
    : fbAppId ? `https://www.facebook.com/dialog/send?app_id=${fbAppId}&link=${enc}&redirect_uri=${enc}`
    : `https://www.facebook.com/sharer/sharer.php?u=${enc}`;
  // "sms:?&body=" works on both Android and iPhone.
  const sms = `sms:?&body=${encodeURIComponent(message)}`;

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { setCopied(false); }
  };

  return (
    <div data-share-invite>
      <label className="sr-only" htmlFor="fp-share-link">Your FLAME PH link</label>
      <div className="flex items-center gap-2">
        <input id="fp-share-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="input min-h-12 min-w-0 flex-1 font-mono text-sm" />
        <button type="button" onClick={copy} data-share-copy className="btn btn-primary min-h-12 shrink-0 px-4">{copied ? "Copied ✓" : "Copy"}</button>
      </div>
      <p role="status" className="sr-only">{copied ? "Link copied" : ""}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <a href={sms} data-share-sms className="btn btn-outline min-h-12 px-2 text-sm">Send by SMS</a>
        <a href={messenger} target="_blank" rel="noopener" data-share-messenger className="btn btn-outline min-h-12 px-2 text-sm">Send by Messenger</a>
      </div>
      {canShare && (
        <button type="button" data-share-more className="btn btn-ghost mt-2 min-h-11 w-full text-sm"
          onClick={() => navigator.share({ title: "FLAME PH", text: message.replace(` ${link}`, ""), url: link }).catch(() => {})}>
          More apps (Viber, WhatsApp, Telegram…)
        </button>
      )}
      <PointsTip signedIn={signedIn} />
    </div>
  );
}

/** Plain-language tip about reward points (owner, 16 Dec 2026). The number comes from the same POINTS rule the Rewards page uses. */
export function PointsTip({ signedIn }: { signedIn: boolean }) {
  const p = POINTS.referral;
  return (
    <div className="mt-3 rounded-xl bg-bg-soft p-3 text-sm" data-points-tip>
      <p className="font-bold text-primary">🎁 Earn {p} reward points per friend</p>
      {signedIn ? (
        <p className="mt-1">This link has your member code. When a friend joins with it and confirms their email, you get <b>{p} points</b>. Invite 10 friends = <b>{p * 10} points</b>.</p>
      ) : (
        <p className="mt-1"><Link href="/join" className="font-semibold text-primary underline">Join free</Link> to get your own invite link. Every friend who joins with it gives you <b>{p} points</b>.</p>
      )}
      <p className="mt-1 text-muted">One balance on FLAME PH, NegosyoDepot, MarketplacePH and Manager&apos;s Pizza. Use your points anywhere in the FLAME PH ecosystem, on rewards like event perks, merch and partner discounts.{" "}
        <Link href={signedIn ? "/account/rewards#points-tips" : "/join"} className="font-semibold text-primary underline">{signedIn ? "See my points" : "Learn more"}</Link>
      </p>
    </div>
  );
}

/** The two buttons in the phone menu. Each opens its panel right under it (one at a time, like the menu sections). */
export function MenuInstallShare({ signedIn, code }: { signedIn: boolean; code?: string | null }) {
  const [open, setOpen] = useState<"install" | "share" | null>(null);
  const btn = (key: "install" | "share", label: string, Icon: () => React.ReactElement) => {
    const isOpen = open === key;
    return (
      <button type="button" onClick={() => setOpen(isOpen ? null : key)} aria-expanded={isOpen} aria-controls={`menu-${key}-panel`} data-menu-action={key}
        className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-[15px] font-bold leading-tight hover:border-primary focus-visible:outline-2 ${isOpen ? "border-2 border-primary bg-primary-soft text-primary" : "border-line"}`}>
        <span aria-hidden className="shrink-0 text-primary"><Icon /></span>
        <span className="min-w-0 flex-1">{label}</span>
        <svg aria-hidden width="16" height="16" viewBox="0 0 12 12" className={`shrink-0 transition-transform motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
      </button>
    );
  };
  return (
    <section aria-label="Add to home screen and share" className="mt-3 space-y-2" data-menu-install-share>
      {btn("install", "Add FLAMEPH at my phone's home screen", PhoneIcon)}
      {open === "install" && <div id="menu-install-panel" role="region" aria-label="Add to home screen" className="rounded-xl border border-line p-3"><InstallPanel /></div>}
      {btn("share", "Copy link & share FLAME PH to a friend", FriendsIcon)}
      {open === "share" && <div id="menu-share-panel" role="region" aria-label="Share FLAME PH" className="rounded-xl border border-line p-3"><ShareInvite code={code} signedIn={signedIn} /></div>}
    </section>
  );
}
