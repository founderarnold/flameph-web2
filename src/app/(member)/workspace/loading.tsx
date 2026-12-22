import { PageSkeleton } from "@/components/loading/PageSkeletons";

// Shows at once when moving between pages inside this section (e.g. a message, a request, Inbox ↔ Workspace). The
// member-wide loading screen above only covers arriving from another section (owner, 22 Dec 2026: "taking so long").
export default function Loading() {
  return <PageSkeleton />;
}
