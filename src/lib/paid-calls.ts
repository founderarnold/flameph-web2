// Video and group calls for paid members (Phase 7 Step 15, migration 0080). The owner approved these rules on
// 28 Dec 2026: "Approve tier rules: paid, up to 5 people, 30 min calls (60 for Pro and Champion), monthly minutes as in
// the table, use Cloudflare." The database holds the same numbers (public settings row "paid_call_rules") and checks
// them (call_permission, my_call_allowance); this file is for the screens and tests. No server-only imports.

/** The membership tiers that already exist (tiers table, setup.sql), in order. */
export const TIERS = ["free", "starter", "micro", "neo", "pro", "champion"] as const;
export type Tier = (typeof TIERS)[number];
export const isTier = (v: unknown): v is Tier => typeof v === "string" && (TIERS as readonly string[]).includes(v);
export const TIER_NAMES: Record<Tier, string> = { free: "Free", starter: "Starter", micro: "Micro", neo: "Neo", pro: "Pro", champion: "Champion" };

/** Every tier except Free counts as paid (while the account is active and the paid end date hasn't passed). */
export const PAID_TIERS = ["starter", "micro", "neo", "pro", "champion"] as const satisfies readonly Tier[];
export const isPaidTier = (v: unknown) => typeof v === "string" && (PAID_TIERS as readonly string[]).includes(v);

/** The approved rules, the same as the database row 0080 adds. */
export const PAID_CALL_RULES = {
  maxPeople: 5,
  callMinutes: { starter: 30, micro: 30, neo: 30, pro: 60, champion: 60 },
  monthlyMinutes: { starter: 120, micro: 240, neo: 360, pro: 480, champion: 600 },
  dailyStarts: 5,
  cameraStartsOff: true,
} as const;

/** What my_call_allowance() returns for the signed-in member. */
export type CallAllowance = {
  paid: boolean; tier: string | null; paid_until: string | null; max_people: number; call_minutes: number;
  monthly_minutes: number; used_minutes: number; left_minutes: number; starts_today: number; daily_starts: number;
  camera_starts_off: boolean; video_on: boolean; group_on: boolean;
};

/** One short line for the member, e.g. "Starter: 82 of 120 video and group minutes left this month. Calls up to 30 minutes." */
export function allowanceText(a: Pick<CallAllowance, "paid" | "tier" | "left_minutes" | "monthly_minutes" | "call_minutes"> | null): string {
  if (!a || !a.paid) return "Video and group calls are for paid FLAME PH members. Voice calls stay free.";
  const name = isTier(a.tier) ? TIER_NAMES[a.tier] : "Paid";
  return `${name}: ${a.left_minutes} of ${a.monthly_minutes} video and group minutes left this month. Calls up to ${a.call_minutes} minutes.`;
}

/**
 * The paid end date the admin typed (YYYY-MM-DD), as the end of that day in the Philippines; empty = no end date.
 * Returns undefined for anything that isn't a real date, so a typo never removes someone's paid time by accident.
 */
export function paidUntilFromForm(v: unknown): string | null | undefined {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const [y, m, day] = s.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, day));
  if (y < 2024 || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== day) return undefined; // e.g. 30 February
  return new Date(`${s}T23:59:59+08:00`).toISOString();
}
