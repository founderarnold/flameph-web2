import { adminContext } from "@/lib/admin/guard";
import { SyncedTableScroll } from "@/components/admin/SyncedTableScroll";
import { deleteMember, setRole, setMemberStatus, setMemberTier } from "../actions";
import { TIERS, TIER_NAMES, isPaidTier } from "@/lib/paid-calls";
import { ROLE_LABELS } from "@/lib/moderation";

type RoleRow = { user_id: string; role: string; chapter_id?: string | null };
type Chapter = { id: string; name: string };

const PARTNER_ROLE_OPTIONS: [string, string][] = [
  ["national_reviewer", "National reviewer (reviews partner applications)"],
  ["chapter_coordinator", "Chapter coordinator (recommends partners in a chapter)"],
  ["chapter_tester", "Chapter tester (partner sample tests)"],
  ["finance", "Finance (commission ledger and payouts)"],
];
const PARTNER_ROLE_KEYS = PARTNER_ROLE_OPTIONS.map(([k]) => k);

/** Founders can give or remove every role. Admins can give or remove only the four partner roles. Every change is in the audit log. */
function RoleControls({ memberId, roles, chapters, isSuper, isAdmin }: { memberId: string; roles: RoleRow[]; chapters: Chapter[]; isSuper: boolean; isAdmin: boolean }) {
  const canRemove = (role: string) => isSuper || (isAdmin && PARTNER_ROLE_KEYS.includes(role));
  return <>
    <div className="flex flex-wrap gap-1">
      {roles.map((role) => (
        <form key={role.role} action={setRole}>
          <input type="hidden" name="user_id" value={memberId} /><input type="hidden" name="role" value={role.role} /><input type="hidden" name="op" value="remove" />
          <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary">{ROLE_LABELS[role.role] ?? role.role}{role.chapter_id && chapters.find((c) => c.id === role.chapter_id) ? ` · ${chapters.find((c) => c.id === role.chapter_id)!.name}` : ""}{canRemove(role.role) && <button className="min-h-6 min-w-6" aria-label={`Remove ${ROLE_LABELS[role.role] ?? role.role}`}>×</button>}</span>
        </form>
      ))}
    </div>
    {(isSuper || isAdmin) && (
      <form action={setRole} className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
        <input type="hidden" name="user_id" value={memberId} /><input type="hidden" name="op" value="add" />
        <select name="role" className="input min-h-10 py-1 text-sm" aria-label="Role">
          {isSuper && <optgroup label="Site roles (founder only)"><option value="editor">Editor (content)</option><option value="chapter_leader">Chapter head (moderates their chapter)</option><option value="admin">Admin</option><option value="super_admin">Founder</option></optgroup>}
          <optgroup label="Partner roles">{PARTNER_ROLE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup>
        </select>
        <select name="chapter_id" className="input min-h-10 py-1 text-sm" aria-label="Chapter (for chapter heads, coordinators and testers)"><option value="">(chapter, if the role needs one)</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.name}</option>)}</select>
        <button className="btn btn-outline min-h-10 px-3 py-1 text-sm sm:col-span-2 xl:col-span-1">Add role</button>
      </form>
    )}
  </>;
}

function StatusControl({ id, status }: { id: string; status: string }) {
  return <form action={setMemberStatus} className="flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status === "active" ? "suspended" : "active"} />
    <span className="rounded-full bg-bg-soft px-2 py-0.5 capitalize">{status}</span><button className="text-sm font-semibold text-mph underline">{status === "active" ? "Suspend" : "Reactivate"}</button>
  </form>;
}

/** Tier and paid end date (Step 15). Paid tiers get video and group calls by themselves when that switch is on "Paid members". */
function TierControl({ id, tier, paidUntil }: { id: string; tier: string; paidUntil: string | null }) {
  const ended = paidUntil && new Date(paidUntil).getTime() < Date.now();
  const day = paidUntil ? new Date(new Date(paidUntil).getTime() + 8 * 3600e3).toISOString().slice(0, 10) : "";
  return <div>
    <span className="capitalize">{tier}</span>
    {isPaidTier(tier) && <span className="block text-xs text-muted">{paidUntil ? (ended ? `Paid time ended ${day} (counts as Free)` : `Paid until ${day}`) : "Paid, no end date"}</span>}
    <details className="mt-1"><summary className="cursor-pointer text-sm font-semibold text-mph underline">Change tier</summary>
      <form action={setMemberTier} className="mt-2 space-y-2"><input type="hidden" name="id" value={id} />
        <label className="block text-xs font-semibold">Tier<select name="tier" defaultValue={tier} className="input mt-1 min-h-11 py-1 text-sm">{TIERS.map((t) => <option key={t} value={t}>{TIER_NAMES[t]}</option>)}</select></label>
        <label className="block text-xs font-semibold">Paid until (empty = no end date)<input type="date" name="paid_until" defaultValue={day} className="input mt-1 min-h-11 py-1 text-sm" /></label>
        <label className="block text-xs font-semibold">Reason (kept in the audit log)<input name="why" required minLength={3} maxLength={300} placeholder="e.g. Paid Starter for January, GCash ref 1234" className="input mt-1 min-h-11 py-1 text-sm" /></label>
        <button className="btn btn-primary min-h-11 w-full px-3 py-1 text-sm">Save tier</button>
      </form>
    </details>
  </div>;
}

const TIER_RESULT: Record<string, string> = {
  ok: "Tier saved. The change and your reason are in the audit log.",
  date: "That end date isn't a real date. Nothing was changed.",
  why: "Please write a short reason. Nothing was changed.",
  bad: "That member or tier wasn't found. Nothing was changed.",
  failed: "That didn't go through. Please try again.",
};

function DeleteMemberControl({ id }: { id: string }) {
  return <details className="mt-3"><summary className="cursor-pointer text-xs font-semibold text-flame-strong">Delete member permanently…</summary><form action={deleteMember} className="mt-2 space-y-2"><input type="hidden" name="id" value={id} /><label className="block text-xs">Type DELETE to confirm<input name="confirmation" className="input mt-1 min-h-10 py-1 text-sm" autoComplete="off" /></label><button className="btn btn-flame min-h-10 w-full px-3 py-1 text-sm">Delete member and owned listings</button></form></details>;
}

const ROLE_RESULT: Record<string, string> = {
  ok: "Role updated. The change is in the audit log.",
  chapter: "Choose a chapter for a chapter head, coordinator or tester.",
  denied: "Only the founder can give or remove that role.",
  failed: "That didn't go through. Please try again.",
};

export default async function Members({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; tier?: string }> }) {
  const sp = await searchParams;
  const { q = "" } = sp;
  const { db, roles: myRoles, user: adminUser } = await adminContext(["super_admin", "admin"]);
  const isSuper = myRoles.includes("super_admin");
  const isAdmin = myRoles.includes("admin");
  let query = db.from("profiles").select("*").order("created_at", { ascending: false }).limit(200);
  if (q) query = query.or(`full_name.ilike.%${q.replace(/[%,()]/g, "")}%,member_code.ilike.%${q.replace(/[%,()]/g, "")}%,city.ilike.%${q.replace(/[%,()]/g, "")}%`);
  const [{ data: profiles }, { data: roleRows }, { data: chapters }, users] = await Promise.all([
    query, db.from("roles").select("*").limit(1000), db.from("chapters").select("id,name").limit(500), db.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const emailOf = new Map((users.data?.users ?? []).map((u) => [u.id, { email: u.email, confirmed: Boolean(u.email_confirmed_at) }]));
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-extrabold text-primary">Members</h1>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */}
        <a href="/admin/export/members" className="btn btn-outline w-full sm:w-auto">Export CSV</a>
      </div>
      {sp.tier && <div role="status" className={`rounded-xl px-4 py-3 text-[15px] font-medium ${sp.tier === "ok" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>{TIER_RESULT[sp.tier] ?? TIER_RESULT.failed}</div>}
      {sp.role && <div role="status" className={`rounded-xl px-4 py-3 text-[15px] font-medium ${sp.role === "ok" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>{ROLE_RESULT[sp.role] ?? ROLE_RESULT.failed}</div>}
      <form className="flex flex-col gap-2 sm:flex-row"><input name="q" defaultValue={q} placeholder="Search name, member ID or city" className="input min-w-0" aria-label="Search members" /><button className="btn btn-primary w-full sm:w-auto">Search</button></form>
      <div className="space-y-3 lg:hidden">
        {(profiles ?? []).map((profile) => {
          const user = emailOf.get(profile.id);
          const memberRoles = (roleRows ?? []).filter((role) => role.user_id === profile.id) as RoleRow[];
          return <article key={profile.id} className="card overflow-hidden">
            <div className="border-b border-line bg-bg-soft p-4">
              <h2 className="break-words font-extrabold text-primary">{profile.full_name ?? "—"}</h2>
              <p className="break-all font-mono text-xs text-muted">{profile.member_code}</p>
            </div>
            <dl className="grid gap-3 p-4 sm:grid-cols-2">
              <div><dt className="text-xs font-bold uppercase text-muted">Email</dt><dd className="break-all">{user?.email || "—"}</dd><dd className="text-xs text-muted">{user?.confirmed ? "verified email" : "unverified"}</dd></div>
              <div><dt className="text-xs font-bold uppercase text-muted">Location</dt><dd>{[profile.city, profile.province].filter(Boolean).join(", ") || "—"}</dd></div>
              <div><dt className="text-xs font-bold uppercase text-muted">Tier</dt><dd><TierControl id={profile.id} tier={profile.tier} paidUntil={profile.paid_until ?? null} /></dd></div>
              <div><dt className="text-xs font-bold uppercase text-muted">Status</dt><dd className="mt-1"><StatusControl id={profile.id} status={profile.status} />{isSuper && profile.id !== adminUser.id && <DeleteMemberControl id={profile.id} />}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs font-bold uppercase text-muted">Roles</dt><dd className="mt-1"><RoleControls memberId={profile.id} roles={memberRoles} chapters={(chapters ?? []) as Chapter[]} isSuper={isSuper} isAdmin={isAdmin} /></dd></div>
            </dl>
          </article>;
        })}
      </div>
      <SyncedTableScroll label="Members table">
        <table className="min-w-[1240px] table-fixed text-left text-[15px]">
          <colgroup><col className="w-[220px]" /><col className="w-[250px]" /><col className="w-[180px]" /><col className="w-[200px]" /><col className="w-[260px]" /><col className="w-[130px]" /></colgroup>
          <thead className="border-b border-line bg-bg-soft"><tr>{["Member", "Email", "Location", "Tier", "Roles", "Status"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
          <tbody>
            {(profiles ?? []).map((p) => {
              const u = emailOf.get(p.id);
              const r = (roleRows ?? []).filter((x) => x.user_id === p.id);
              return (
                <tr key={p.id} className="border-b border-line align-top last:border-0">
                  <td className="break-words px-3 py-2"><b>{p.full_name ?? "—"}</b><br /><span className="break-all font-mono text-xs">{p.member_code}</span></td>
                  <td className="break-all px-3 py-2">{u?.email}<br /><span className="text-xs text-muted">{u?.confirmed ? "verified email" : "unverified"}</span></td>
                  <td className="break-words px-3 py-2">{[p.city, p.province].filter(Boolean).join(", ") || "—"}</td>
                  <td className="px-3 py-2"><TierControl id={p.id} tier={p.tier} paidUntil={p.paid_until ?? null} /></td>
                  <td className="px-3 py-2">
                    <RoleControls memberId={p.id} roles={r as RoleRow[]} chapters={(chapters ?? []) as Chapter[]} isSuper={isSuper} isAdmin={isAdmin} />
                  </td>
                  <td className="px-3 py-2">
                    <StatusControl id={p.id} status={p.status} />
                    {isSuper && p.id !== adminUser.id && <DeleteMemberControl id={p.id} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </SyncedTableScroll>
    </div>
  );
}
