import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { communityError } from "@/lib/communities";
import { AreaForm } from "../AreaForm";
import { areaChapters } from "../chapters";

export const metadata = { title: "Add a community for my area", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const chapters = await areaChapters(ctx);
  return (
    <div className="max-w-3xl space-y-4">
      <p><Link href="/admin/communities/area" className="font-semibold text-primary underline">← My area&apos;s communities</Link></p>
      <h1 className="text-2xl font-extrabold text-primary">Add a community for my area</h1>
      <p className="text-muted">An official FLAME PH group, page or channel for your chapter. It starts hidden. After saving you can enter its count; an admin then checks it and shows it on the website.</p>
      {sp.err && <Notice tone="danger">{communityError(sp.err)}</Notice>}
      {chapters.length === 0 ? <Notice tone="warn">Your account doesn&apos;t have a chapter yet. Please ask an admin to set your chapter.</Notice> : <AreaForm chapters={chapters} />}
    </div>
  );
}
