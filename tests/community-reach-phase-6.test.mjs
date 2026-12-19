// Community Reach Phase 6 (owner ask and GO 18 Dec 2026): chapter leaders manage their own area (their counts wait for an
// admin's approval; they add hidden drafts), and cover pictures on the cards. Migration 0056.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = async (p) => (await readFile(new URL(`../${p}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");
const sql = await read("supabase/migrations/0056_community_chapters_covers.sql");
const undo = await read("supabase/rollback/0056_community_chapters_covers_undo.sql");

test("0056 is additive: existing counts become approved, so nothing public changes", () => {
  assert.match(sql, /add column if not exists review_status text not null default 'approved'/);
  assert.match(sql, /add column if not exists chapter_id uuid references public\.chapters \(id\) on delete set null/);
  assert.match(sql, /add column if not exists cover_path text/);
  assert.doesNotMatch(sql, /drop table|drop column|delete from|truncate/i);
  // Only two functions change shape (dropped and made again with the same rights).
  assert.deepEqual([...sql.matchAll(/drop function if exists public\.(\w+)/g)].map((m) => m[1]), ["community_admin_list", "community_history"]);
});

test("counts stay append-only; only a pending count can be decided, once", () => {
  assert.match(sql, /old\.review_status = 'pending' and new\.review_status in \('approved', 'rejected'\)/);
  assert.match(sql, /raise exception 'append_only';/);
});

test("the total and every 'latest count' use approved counts only", () => {
  const summary = sql.slice(sql.indexOf("function public.community_reach_summary()"));
  assert.match(summary, /from public\.social_community_counts k where k\.review_status = 'approved'/);
  assert.match(summary, /'cover_path', cover_path/);
  assert.match(sql, /grant execute on function public\.community_reach_summary\(\) to service_role;/);
  const list = sql.slice(sql.indexOf("create function public.community_admin_list()"), sql.indexOf("grant execute on function public.community_admin_list()"));
  assert.equal((list.match(/k\.review_status = 'approved'/g) ?? []).length, 2);
});

test("chapter leaders: own chapter only, drafts only, counts wait; admin-only things stay admin-only", () => {
  assert.match(sql, /public\.is_admin\(\) or \(p_chapter is not null and p_chapter in \(select public\.my_chapter_ids\(\)\)\)/);
  assert.match(sql, /v_status text := case when public\.is_admin\(\) then 'approved' else 'pending' end/);
  assert.match(sql, /if v_old\.status <> 'draft' then raise exception 'not_draft'/);
  assert.match(sql, /'draft', false, v_chapter, 'Added by a chapter leader/);
  for (const f of ["community_pending_counts", "community_review_counts", "community_admin_list", "community_save"])
    assert.match(sql, new RegExp(`function public\\.${f}\\([^)]*\\)[\\s\\S]*?perform public\\.community_guard\\(\\)`), f);
  for (const f of ["community_area_ok(uuid)", "community_area_list()", "community_area_save(uuid, jsonb)", "community_area_record_counts(jsonb)", "community_pending_counts()", "community_review_counts(bigint[], text, text)", "community_history(uuid)"])
    assert.ok(sql.includes(`revoke all on function public.${f} from public, anon;`), f);
});

test("undo deletes waiting and rejected counts before removing the mark, and restores the 0054 functions", () => {
  assert.match(undo, /disable trigger social_community_counts_append_only;\ndelete from public\.social_community_counts where review_status <> 'approved';/);
  assert.ok(undo.indexOf("delete from public.social_community_counts") < undo.indexOf("drop column if exists review_status"));
  assert.match(undo, /^begin;$/m);
  assert.match(undo, /^commit;$/m);
});

test("pages: leaders use the area pages; approval page and form fields are admins only", async () => {
  for (const p of ["area/page.tsx", "area/new/page.tsx", "area/[id]/page.tsx", "area/actions.ts"])
    assert.match(await read(`src/app/admin/communities/${p}`), /adminContext\(\[("super_admin", "admin", "chapter_leader"|\.\.\.AREA)\]\)/, p);
  assert.match(await read("src/app/admin/communities/review/page.tsx"), /adminContext\(\["super_admin", "admin"\]\)/);
  const area = await read("src/app/admin/communities/area/actions.ts");
  assert.match(area, /community_area_record_counts/);
  assert.doesNotMatch(area, /public_ok|featured|community_save"|community_set_status/);
  // Screenshot stored only after the database says the community is in this person's area.
  assert.ok(area.indexOf("myArea(ctx)") < area.indexOf('storage.from("private-docs").upload'));
  const actions = await read("src/app/admin/communities/actions.ts");
  assert.match(actions, /community_review_counts/);
  assert.match(actions, /COVER\.folder/);
  assert.match(actions, /if \(decision === "noop"\) return redirect\(here\);/);
});

test("public history and changes read approved counts only (and still work before 0056)", async () => {
  const srv = await read("src/lib/communities-server.ts");
  assert.match(srv, /\.eq\("review_status", "approved"\)/);
  assert.match(srv, /\/review_status\/\.test\(error\.message\)/);
});

test("cards show the cover strip; the phone cuts covers to 3:1 before upload", async () => {
  const card = await read("src/components/community/CommunityCard.tsx");
  assert.match(card, /mediaUrl\(c\.cover_path\)/);
  assert.match(card, /aspect-\[3\/1\]/);
  const input = await read("src/components/community/CoverInput.tsx");
  assert.match(input, /COVER\.width \/ COVER\.height/);
  assert.match(input, /toBlob\(ok, "image\/jpeg", 0\.8\)/);
  const C = await read("src/lib/communities.ts");
  assert.match(C, /COVER = \{ width: 1200, height: 400, folder: "communities\/covers" \}/);
});

test("admin menu: leaders see My area, admins see the waiting count", async () => {
  const menu = await read("src/lib/admin/menu.ts");
  assert.match(menu, /href: "\/admin\/communities\/area", [^\n]*roles: CHAPTER_DESK/);
  assert.match(menu, /href: "\/admin\/communities\/review", [^\n]*roles: ADMIN, count: "communities"/);
  assert.match(await read("src/app/admin/layout.tsx"), /communities: \(\) => db\.from\("social_community_counts"\)[^\n]*\.eq\("review_status", "pending"\)/);
});
