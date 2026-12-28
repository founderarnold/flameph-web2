"use client";
import { useEffect } from "react";
import type { OpenKind } from "@/lib/share-opens";

/** Tells the site's server that this share link was opened. Fire and forget: shows nothing and never delays the page. */
export function CountOpen({ kind, code }: { kind: OpenKind; code: string }) {
  useEffect(() => {
    const body = JSON.stringify({ k: kind, r: code });
    try {
      if (navigator.sendBeacon?.("/api/share-open", new Blob([body], { type: "application/json" }))) return;
    } catch { /* fall through */ }
    fetch("/api/share-open", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
  }, [kind, code]);
  return null;
}
