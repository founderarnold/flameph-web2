import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "../Notice";
import { PropertyForm } from "../PropertyForm";

export default async function NewProperty({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await adminContext(["super_admin", "admin"]);
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/real-estate/listings" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">All properties</Link>
      <h1 className="text-3xl font-extrabold text-primary">Add a property</h1>
      <p className="text-muted">Post only properties that Mapiles Realty Corporate H gave you in writing, with permission to use the photos.</p>
      <Notice {...await searchParams} />
      <PropertyForm />
    </div>
  );
}
