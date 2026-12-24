"use client";
import { useEffect } from "react";

/** After a form sends the admin back to this page, bring the box they were using back into view. */
export function ScrollIntoView({ id }: { id: string }) {
  useEffect(() => { document.getElementById(id)?.scrollIntoView({ block: "start" }); }, [id]);
  return null;
}
