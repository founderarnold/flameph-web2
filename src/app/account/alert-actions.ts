"use server";
import { isAdminRole, requireUser } from "@/lib/auth";
import { sendPush } from "@/lib/push";
import { TEST_ALERT } from "@/lib/phone-alerts";

const RECENT = new Map<string, number[]>();

/**
 * "Send a test alert": one sample alert to the signed-in person's OWN devices only, so they can see how it looks on
 * their lock screen. Nobody else is messaged. Admins get the sample admin alert.
 */
export async function sendTestAlert(): Promise<{ sent: number }> {
  const { user, roles } = await requireUser("/account/settings#notifications");
  // At most 5 test alerts per person in 10 minutes (per server copy; enough to stop a stuck button).
  const now = Date.now();
  const recent = (RECENT.get(user.id) ?? []).filter((t) => now - t < 600_000);
  if (recent.length >= 5) return { sent: 0 };
  RECENT.set(user.id, [...recent, now]);
  const sample = isAdminRole(roles) ? TEST_ALERT.staff : TEST_ALERT.member;
  const sent = await sendPush(user.id, { ...sample, tag: "test-alert", urgent: true, count: 1 });
  return { sent };
}
