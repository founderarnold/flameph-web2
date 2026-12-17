import { ALL_ROLES, requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { WAITING_FILTER } from "@/lib/business-review-queue";
import { adminMenuFor, countKeysFor, type AdminCountKey } from "@/lib/admin/menu";
import { AdminMenu } from "@/components/admin/AdminMenu";

export const metadata = { title: "Admin", robots: { index: false } };

/** "Waiting" numbers shown in the admin menu. Admins only; a count that fails is simply left out. */
async function waitingCounts(keys: AdminCountKey[]): Promise<Partial<Record<AdminCountKey, number>>> {
  const db = keys.length ? createAdminClient() : null;
  if (!db) return {};
  const queries: Record<AdminCountKey, () => PromiseLike<{ count: number | null }>> = {
    submissions: () => db.from("submissions").select("id", { count: "exact", head: true }).eq("status", "new"),
    directory: () => db.from("businesses").select("id", { count: "exact", head: true }).or(WAITING_FILTER),
    moderation: () => db.from("moderation_reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    partners: () => db.from("partner_applications").select("id", { count: "exact", head: true }).eq("status", "submitted"),
    privacy: () => db.from("privacy_requests").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"]),
    ai: () => db.from("ai_feedback").select("id", { count: "exact", head: true }).eq("helpful", false).eq("reviewed", false),
    communities: () => db.from("social_community_counts").select("id", { count: "exact", head: true }).eq("review_status", "pending"),
  };
  const settled = await Promise.allSettled(keys.map((k) => queries[k]()));
  return Object.fromEntries(keys.map((k, i) => [k, settled[i].status === "fulfilled" ? (settled[i].value.count ?? 0) : 0]));
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Partner roles (0031) may enter too; their menu shows only the partner pages their role opens.
  const { roles } = await requireStaff(ALL_ROLES);
  const isAdmin = roles.includes("super_admin") || roles.includes("admin");
  // One menu list (src/lib/admin/menu.ts), filtered to the pages this person's roles open.
  const groups = adminMenuFor(roles);
  const counts = isAdmin ? await waitingCounts(countKeysFor(groups)) : {};
  return (
    <div className="container-x grid gap-6 py-6 lg:grid-cols-[260px_1fr]">
      <nav aria-label="Admin" className="lg:sticky lg:top-24 lg:self-start">
        <AdminMenu groups={groups} counts={counts} variant="phone" />
        <AdminMenu groups={groups} counts={counts} variant="desktop" />
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
