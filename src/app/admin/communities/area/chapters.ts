import "server-only";
import type { adminContext } from "@/lib/admin/guard";
import type { ChapterOption } from "../CommunityForm";

/** The chapters this person may add communities to: their own as chapter leader, or every chapter for an admin. */
export async function areaChapters(ctx: Awaited<ReturnType<typeof adminContext>>): Promise<ChapterOption[]> {
  if (!ctx.isAdmin && ctx.chapterIds.length === 0) return [];
  let q = ctx.db.from("chapters").select("id, name").order("name");
  if (!ctx.isAdmin) q = q.in("id", ctx.chapterIds);
  const { data } = await q;
  return (data ?? []) as ChapterOption[];
}
