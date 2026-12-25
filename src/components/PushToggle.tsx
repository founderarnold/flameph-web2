"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { isIOS } from "@/lib/phone-alerts";
import { sendTestAlert } from "@/app/account/alert-actions";
import { authCookieDomain } from "@/lib/chat-app";

// Phase 7 Step 12: one alert per phone. flameph.org and chat.flameph.org are two addresses, and each can hold its own
// alert sign-up on the same phone, which would show every alert twice. The phone keeps the address of its newest
// sign-up in a cookie shared by both addresses (it is not secret: sending an alert also needs the server's own key);
// the older one is removed when a newer one is made, and isn't saved again.
const EP = "flame_push_ep";
function lastEndpoint(): string | null {
  const m = document.cookie.match(/(?:^|; )flame_push_ep=([^;]*)/);
  try { return m ? decodeURIComponent(m[1]) : null; } catch { return null; }
}
function rememberEndpoint(endpoint: string | null) {
  const domain = authCookieDomain(window.location.host);
  const tail = `; Path=/; SameSite=Lax${domain ? `; Domain=${domain}` : ""}${window.location.protocol === "https:" ? "; Secure" : ""}`;
  document.cookie = endpoint ? `${EP}=${encodeURIComponent(endpoint)}; Max-Age=31536000${tail}` : `${EP}=; Max-Age=0${tail}`;
}

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function toKey(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "ios-install" | "off" | "on" | "blocked" | "busy" | "elsewhere";

async function save(sub: PushSubscription, userId: string) {
  const j = sub.toJSON();
  const { error } = await createClient()!.from("push_subscriptions").upsert({ endpoint: sub.endpoint, user_id: userId, p256dh: j.keys!.p256dh, auth: j.keys!.auth }, { onConflict: "endpoint" });
  if (error) throw error;
}

/**
 * Phone alerts for this device (Android, iPhone added to the Home Screen, computers). Shows the member how to get them
 * where the browser needs a step first (iPhone: Add to Home Screen; blocked: allow in settings), and a "Send a test
 * alert" button once they are on, so the member sees exactly how an alert looks on their phone.
 */
export function PushToggle({ userId, compact = false, forCalls = false }: { userId: string; compact?: boolean; forCalls?: boolean }) {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState("");
  const [test, setTest] = useState("");

  useEffect(() => {
    const ios = isIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches;
    const supported = Boolean(KEY) && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!supported) return setState(ios && !standalone ? "ios-install" : "unsupported");
    if (Notification.permission === "denied") return setState("blocked");
    navigator.serviceWorker.getRegistration("/push-sw.js").then(async (r) => {
      const sub = await r?.pushManager.getSubscription();
      if (!sub) return setState("off");
      // A newer sign-up on the other FLAME PH address of this phone gets the alerts: don't save this one again.
      const last = lastEndpoint();
      if (last && last !== sub.endpoint) return setState("elsewhere");
      // Saved again for whoever is signed in now, in case the device was removed after an old alert bounced.
      await save(sub, userId).catch(() => {});
      rememberEndpoint(sub.endpoint);
      setState("on");
    }).catch(() => setState("off"));
  }, [userId]);

  async function turnOn() {
    setState("busy"); setError(""); setTest("");
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/push-sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(KEY!) });
      await save(sub, userId);
      // One alert per phone: remove this phone's sign-up on the other FLAME PH address (if any).
      const last = lastEndpoint();
      if (last && last !== sub.endpoint) await createClient()?.from("push_subscriptions").delete().eq("endpoint", last);
      rememberEndpoint(sub.endpoint);
      setState("on");
    } catch {
      setError("Couldn't turn on alerts on this device. Please try again.");
      setState("off");
    }
  }

  async function turnOff() {
    setState("busy"); setTest("");
    const reg = await navigator.serviceWorker.getRegistration("/push-sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await createClient()?.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      if (lastEndpoint() === sub.endpoint) rememberEndpoint(null);
      await sub.unsubscribe();
    }
    setState("off");
  }

  async function tryIt() {
    setTest("Sending…");
    const r = await sendTestAlert().catch(() => ({ sent: 0 }));
    setTest(r.sent ? "Sent. Look at your phone's notification screen in a few seconds." : "We couldn't reach this device. Turn alerts off and on again, then try once more.");
  }

  if (state === "loading") return null;
  const Wrap = compact ? "div" : "section";
  return (
    <Wrap className={compact ? "rounded-lg border border-line p-4" : "card p-5"} aria-labelledby="phone-alerts-h" data-testid="phone-alerts">
      <h2 id="phone-alerts-h" className={compact ? "font-bold" : "text-lg font-bold"}>{forCalls ? "Call alerts" : "Phone alerts"} {state === "on" && <span className="ml-1 rounded-full bg-ok-soft px-2 py-0.5 text-xs font-bold text-ok">On</span>}</h2>
      {state === "on" && <p className="mt-1 text-sm text-muted">On for this device. You get an alert on your lock screen for new inquiries, messages, and updates on your applications.</p>}
      {state === "off" && forCalls && <p className="mt-1 text-sm text-muted" data-call-alert-why>Get an alert when someone calls you, even when FLAME PH isn&apos;t open. The alert says only &quot;Incoming call on FLAME PH&quot;, with no name and no business details, because it can show on a locked screen. Your phone asks you to allow it after you tap the button.</p>}
      {state === "elsewhere" && <p className="mt-1 text-sm text-muted" data-alerts-elsewhere>Alerts on this phone already come through your other FLAME PH app (flameph.org or FLAME PH CHAT), so you don&apos;t get each alert twice.</p>}
      {state === "off" && !forCalls && <p className="mt-1 text-sm text-muted">Get an alert on this phone&apos;s lock screen when a buyer sends an inquiry, a member messages you, or the FLAME PH team decides on your application.</p>}
      {state === "blocked" && (
        <div className="mt-1 space-y-1 text-sm text-muted">
          <p>Alerts are blocked for flameph.org on this device. To allow them:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Android (Chrome):</strong> tap the icon left of the web address, then Permissions or Notifications, then Allow. Come back and refresh this page.</li>
            <li><strong>iPhone:</strong> open Settings, then Notifications, then FLAME PH, and turn on Allow Notifications.</li>
          </ul>
        </div>
      )}
      {state === "ios-install" && (
        <div className="mt-1 space-y-1 text-sm">
          <p className="text-muted">On iPhone and iPad, alerts work after you add FLAME PH to your Home Screen (iOS 16.4 or later):</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>In Safari, tap the <strong>Share</strong> button (the square with an arrow).</li>
            <li>Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
            <li>Open <strong>FLAME PH</strong> from your Home Screen, sign in, and come back here to turn on alerts.</li>
          </ol>
        </div>
      )}
      {state === "unsupported" && <p className="mt-1 text-sm text-muted">This browser can&apos;t show alerts. On Android use Chrome; on iPhone add FLAME PH to your Home Screen. You still see everything in your Business inbox.</p>}
      {state === "elsewhere" && (
        <div className="mt-3"><button type="button" onClick={turnOn} className="btn btn-outline min-h-11">Get alerts here instead</button></div>
      )}
      {(state === "on" || state === "off" || state === "busy") && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={state === "on" ? turnOff : turnOn} disabled={state === "busy"} className={`btn min-h-11 ${state === "on" ? "btn-outline" : "btn-primary"}`}>
            {state === "busy" ? "Please wait…" : state === "on" ? "Turn off on this device" : forCalls ? "Turn on call alerts" : "Turn on phone alerts"}
          </button>
          {state === "on" && <button type="button" onClick={tryIt} className="btn btn-outline min-h-11">Send a test alert</button>}
        </div>
      )}
      {test && <p role="status" className="mt-2 text-sm">{test}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-warn">{error}</p>}
    </Wrap>
  );
}
