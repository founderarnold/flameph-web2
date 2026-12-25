import "server-only";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/server";
import { ORG } from "@/lib/site";
import { pushPayload, type PushMsg } from "@/lib/phone-alerts";

const PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const PRIVATE = process.env.VAPID_PRIVATE_KEY;
export const pushEnabled = Boolean(PUBLIC && PRIVATE);
if (pushEnabled) webpush.setVapidDetails(`mailto:${ORG.emailPrimary}`, PUBLIC!, PRIVATE!);

/**
 * Sends a notification to every device a member turned push on for. Never throws; removes expired devices.
 * Urgent alerts (applications, decisions, admin alerts) are sent with high urgency, so Android and iPhone deliver them
 * at once even when the phone is saving battery; the rest use normal urgency, as before.
 */
export async function sendPush(userId: string, msg: PushMsg, opt: { ttl?: number } = {}) {
  const admin = createAdminClient();
  if (!pushEnabled || !admin) return 0;
  const { data: subs } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", userId);
  const payload = pushPayload(msg);
  let sent = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
        { TTL: opt.ttl ?? (msg.urgent ? 3 * 86400 : 86400), urgency: msg.urgent ? "high" : "normal", ...(msg.tag ? { topic: topicOf(msg.tag) } : {}) });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
    }
  }));
  return sent;
}

/** Push "topic" (replaces an undelivered alert about the same thing while the phone is offline): max 32 URL-safe characters. */
function topicOf(tag: string) {
  return tag.replace(/[^A-Za-z0-9_-]/g, "").slice(-32) || "flameph";
}
