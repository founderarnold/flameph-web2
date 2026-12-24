"use client";
// Phase 7 Step 11: "Open FLAME PH CHAT" on flameph.org and "Back to flameph.org" on chat.flameph.org. Both open the
// SAME chat on the other address. During a call the link opens a new tab, because a browser ends a call when its
// page closes; the call stays in this tab (owner's plan, 24 Dec 2026).
import { usePathname } from "next/navigation";
import { useActiveCall } from "@/lib/call-dock";
import { chatAppHref, mainSiteHref } from "@/lib/chat-app";

export function CrossSiteLink({ to, base, className = "" }: { to: "chat" | "main"; base: string; className?: string }) {
  const path = usePathname() || "/";
  const call = useActiveCall();
  const href = to === "chat" ? chatAppHref(path, base) : mainSiteHref(path, base);
  if (!href) return null;
  const label = to === "chat" ? "Open FLAME PH CHAT" : "flameph.org";
  return (
    <a href={href} data-cross-site={to} {...(call ? { target: "_blank", rel: "noopener", "data-new-tab": "" } : {})}
      title={call ? "Opens in a new tab. Your call stays here." : to === "chat" ? "The same chat, full size" : "The same chat on flameph.org"}
      className={`inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold ${className}`}>
      {to === "main" && <span aria-hidden>←</span>}{label}{call ? <span className="text-xs font-normal"> (new tab, call stays here)</span> : <span aria-hidden> ↗</span>}
    </a>
  );
}
