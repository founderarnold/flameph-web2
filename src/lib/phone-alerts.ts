// Phone alerts that are easy to notice (owner request, 14 Dec 2026). Shared by the server, the app worker's payload,
// Admin > Settings and the tests. No server-only imports here.
//
// Two switches, both OFF until the owner turns them on in Admin > Settings > Phone alerts (settings row "phone_alerts",
// migration 0053):
//   * staff:      admins get a phone alert and an Inbox notice for every new application, form, offer, complaint,
//                 sponsor application and campaign sent for review (the email to the FLAME PH inbox continues as before);
//   * applicants: members get a phone alert, an Inbox notice and an email when the team decides on their own application
//                 (role sign-ups, campaigns; partner applications also get the phone alert on top of today's notice).
// While a switch is OFF nobody new is messaged: the admin who pressed the button gets a "[TEST]" copy instead, so the
// wording can be checked safely. Preview copies of the site never message anyone.

export type AlertFlags = { staff: boolean; applicants: boolean };
export const DEFAULT_ALERT_FLAGS: AlertFlags = { staff: false, applicants: false };

/** The saved switches, with anything missing or odd read as OFF. */
export function alertFlags(value: unknown): AlertFlags {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return { staff: v.staff === true, applicants: v.applicants === true };
}

/** What the app worker receives. Kept small: phones drop pushes over about 4 KB. */
export type PushMsg = {
  title: string;
  body: string;
  url?: string;
  tag?: string;       // one alert per thing: a newer alert about the same thing replaces the old one (and rings again)
  urgent?: boolean;   // stays on screen until opened, and is delivered at once even when the phone is saving battery
  count?: number;     // number shown on the FLAME PH app icon (Android and iPhone home screen apps that support it)
};

export function pushPayload(m: PushMsg): string {
  const out: PushMsg = { title: m.title.slice(0, 120) || "FLAME PH", body: (m.body ?? "").slice(0, 240), url: safePath(m.url) };
  if (m.tag) out.tag = m.tag.replace(/[^\w:./-]/g, "").slice(0, 80);
  if (m.urgent) out.urgent = true;
  if (typeof m.count === "number" && Number.isFinite(m.count) && m.count > 0) out.count = Math.min(999, Math.floor(m.count));
  return JSON.stringify(out);
}

/** Only paths on flameph.org are opened from an alert. */
export function safePath(url: string | undefined): string {
  return typeof url === "string" && /^\/(?!\/)[^\s]*$/.test(url) ? url.slice(0, 300) : "/workspace/inbox";
}

/** Plain words for the sample alerts sent by "Send a test alert". */
export const TEST_ALERT = {
  member: { title: "FLAME PH test alert", body: "It works! This is how FLAME PH tells you about new inquiries, messages and updates on your applications.", url: "/workspace/inbox#notifications" },
  staff: { title: "[TEST] New application waiting for review", body: "Sample admin alert. Real ones say who applied and open the right page in Admin.", url: "/admin" },
} as const;

/** iPhone and iPad only show web alerts for a site added to the Home Screen (iOS 16.4 or later). */
export function isIOS(ua: string, platform = "", touchPoints = 0): boolean {
  return /iPad|iPhone|iPod/.test(ua) || (platform === "MacIntel" && touchPoints > 1);
}
