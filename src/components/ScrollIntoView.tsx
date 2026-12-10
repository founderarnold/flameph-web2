"use client";
import { useEffect } from "react";

/** Brings an element into view after a form sends the member back here (a redirect from an action drops the #anchor). */
export function ScrollIntoView({ id }: { id: string }) {
  useEffect(() => { document.getElementById(id)?.scrollIntoView({ block: "center" }); }, [id]);
  return null;
}
