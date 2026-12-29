import Link from "next/link";
import type { MyApplication } from "@/lib/form-prefill";

/** Above the form, for a member who already applied: where it is now, so nobody sends the same form twice. */
export function AlreadyApplied({ a }: { a: MyApplication }) {
  return (
    <aside className="card mb-5 border-2 border-primary p-4 sm:p-5" data-already-applied>
      <p className="text-lg font-extrabold text-primary">You already applied on {new Date(a.sent).toLocaleDateString("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" })}</p>
      <p className="mt-1">Now: <b>{a.status.text}</b></p>
      <p className="mt-1">What to do now: {a.next.todo}</p>
      <Link href={`/account/property-requests#${a.reference}`} className="btn btn-primary mt-3 min-h-12 w-full sm:w-auto">Open my application</Link>
      <p className="mt-2 text-sm text-muted">Use the form below only if your details changed.</p>
    </aside>
  );
}
