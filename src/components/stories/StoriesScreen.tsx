"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { StoryGroup } from "@/lib/stories";
import { openStories } from "./open-stories";

/** /stories/<post>: opens the full-screen viewer at once; closing it goes back, or to Home when the link came from outside. */
export function StoriesScreen({ groups, group, item, say }: { groups: StoryGroup[]; group: number; item: number; say: string }) {
  const router = useRouter();
  useEffect(() => {
    const leave = () => {
      const fromHere = typeof document !== "undefined" && document.referrer.startsWith(window.location.origin);
      if (fromHere && window.history.length > 1) router.back(); else router.replace("/home");
    };
    openStories(groups, group, item, { onClose: leave, say });
    return () => { (window as unknown as { FlameStoryViewer?: { close(): void } }).FlameStoryViewer?.close(); };
    // Opens once for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="mx-auto max-w-2xl py-10 text-center text-muted">
      <h1 className="sr-only">Stories</h1>
      <p>Opening stories…</p>
    </div>
  );
}
