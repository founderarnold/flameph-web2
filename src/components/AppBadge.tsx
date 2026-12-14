"use client";
import { useEffect } from "react";

/**
 * The number on the FLAME PH app icon (home screen app on Android and iPhone, and computers that support it). A new
 * alert sets it (app worker); opening the Business inbox sets it to what is still waiting, or clears it.
 */
export function AppBadge({ count }: { count: number }) {
  useEffect(() => {
    const n = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!n.setAppBadge) return;
    (count > 0 ? n.setAppBadge(Math.min(count, 999)) : n.clearAppBadge?.())?.catch(() => {});
  }, [count]);
  return null;
}
