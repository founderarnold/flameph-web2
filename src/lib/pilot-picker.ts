// Admin > Chat launch: pick pilot members from a list (owner's ask, 24 Dec 2026) instead of typing an email.
// No imports (used by tests too): the role words come in from ROLE_LABELS (src/lib/moderation.ts).

export type PickerProfile = { id: string; full_name: string | null; member_code: string | null; city: string | null; status: string | null };
export type PickerRow = {
  id: string; name: string; email: string | null; code: string | null; city: string | null;
  /** "Founder", "Admin" or "Member", the label that answers "is this an admin?" */
  level: "Founder" | "Admin" | "Member";
  /** Every other role, in plain words (Chapter head, Editor, …). */
  roles: string[];
  inPilot: boolean;
  /** Suspended or closed accounts can't be added (calls and chats refuse them anyway). */
  canAdd: boolean;
  status: string;
};

export const PICKER_LIMIT = 60;

/** One row per member: admins first (Founder, then Admin), then everyone else by name. */
export function pickerRows(profiles: PickerProfile[], roles: { user_id: string; role: string }[], emails: Map<string, string | null>, pilotIds: Set<string>, roleLabels: Record<string, string>): PickerRow[] {
  const byUser = new Map<string, string[]>();
  for (const r of roles) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r.role]);
  const rank = { Founder: 0, Admin: 1, Member: 2 } as const;
  return profiles.map((p) => {
    const mine = byUser.get(p.id) ?? [];
    const level = mine.includes("super_admin") ? "Founder" : mine.includes("admin") ? "Admin" : "Member";
    const status = p.status ?? "active";
    return {
      id: p.id, name: p.full_name?.trim() || "FLAME PH member", email: emails.get(p.id) ?? null, code: p.member_code, city: p.city,
      level, roles: [...new Set(mine.filter((r) => r !== "super_admin" && r !== "admin").map((r) => roleLabels[r] ?? r))],
      inPilot: pilotIds.has(p.id), canAdd: status === "active", status,
    } satisfies PickerRow;
  }).sort((a, b) => rank[a.level] - rank[b.level] || a.name.localeCompare(b.name));
}

/** The search words, made safe for the database filter (same rule as Admin > Members). */
export const cleanSearch = (q: unknown) => String(q ?? "").replace(/[%,()*\\]/g, "").trim().slice(0, 60);
