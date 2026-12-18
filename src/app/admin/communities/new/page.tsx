import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { communityError } from "@/lib/communities";
import { CommunityForm } from "../CommunityForm";

export const metadata = { title: "Add a community", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin"]);
  const { data: chapters } = await ctx.db.from("chapters").select("id, name").order("name");
  return (
    <div className="max-w-3xl space-y-4">
      <p><Link href="/admin/communities" className="font-semibold text-primary underline">← Social media communities</Link></p>
      <h1 className="text-2xl font-extrabold text-primary">Add an official community</h1>
      <p className="text-muted">It starts as a hidden Draft. After saving you can enter its count, see the card preview, and make it Active.</p>
      {sp.err && <Notice tone="danger">{communityError(sp.err)}</Notice>}
      <CommunityForm chapters={chapters ?? []} />
    </div>
  );
}
