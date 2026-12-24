"use client";
// Phase 7 Step 11: the frame of chat.flameph.org. Only the chat screens, full size: a slim top bar and, on phones, a
// bottom bar with Chats, Groups, Calls and Settings. Same pages as flameph.org/messages underneath.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CrossSiteLink } from "@/components/chat-app/CrossSiteLink";

const TABS = [
  { key: "chats", href: "/", label: "Chats", icon: "💬" },
  { key: "groups", href: "/messages?v=groups", label: "Groups", icon: "👥" },
  { key: "calls", href: "/calls", label: "Calls", icon: "📞" },
  { key: "settings", href: "/settings", label: "Settings", icon: "⚙️" },
] as const;

function current(path: string, v: string | null): string {
  if (/^\/(messages\/)?calls/.test(path)) return "calls";
  if (/^\/(messages\/)?settings/.test(path)) return "settings";
  if (/^\/(messages\/)?g\//.test(path) || v === "groups") return "groups";
  if (path === "/" || path === "/messages") return "chats";
  return "";
}

export function ChatAppFrame({ mainBase, signedIn, children }: { mainBase: string; signedIn: boolean; children: React.ReactNode }) {
  const path = usePathname() || "/";
  const v = useSearchParams().get("v");
  const on = current(path, v);
  return (
    <div data-chat-app className="flex min-h-dvh flex-col bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-2">
          <Link href="/" className="flex min-h-11 items-center gap-2 font-heading text-lg font-extrabold text-primary" aria-label="FLAME PH CHAT, all chats">
            <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-flame text-white">🔥</span>
            <span>FLAME PH <span className="text-flame">CHAT</span></span>
          </Link>
          {signedIn && (
            <nav aria-label="Chat app" className="ml-4 hidden items-center gap-1 md:flex">
              {TABS.map((t) => (
                <Link key={t.key} href={t.href} aria-current={on === t.key ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold ${on === t.key ? "bg-primary text-white" : "hover:bg-bg-soft"}`}>
                  <span aria-hidden>{t.icon}</span>{t.label}
                </Link>
              ))}
            </nav>
          )}
          <span className="flex-1" />
          <CrossSiteLink to="main" base={mainBase} className="border border-line hover:bg-bg-soft" />
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-3 pb-24 pt-3 md:pb-8">{children}</main>
      {signedIn && (
        <nav aria-label="Chat app" data-chat-app-tabs
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] md:hidden">
          {TABS.map((t) => (
            <Link key={t.key} href={t.href} aria-current={on === t.key ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center text-xs font-semibold ${on === t.key ? "text-primary" : "text-muted"}`}>
              <span aria-hidden className="text-lg">{t.icon}</span>{t.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

/** chat.flameph.org while the "Full chat app" switch is Off (or not on for this member yet). */
export function ChatAppSoon({ mainBase }: { mainBase: string }) {
  return (
    <section data-chat-app-off className="card mx-auto mt-10 max-w-md p-6 text-center">
      <h1 className="font-heading text-2xl font-extrabold text-primary">FLAME PH CHAT is coming soon</h1>
      <p className="mt-2 text-muted">Your chats are already on FLAME PH Messages. Same sign-in, same chats.</p>
      <a href={`${mainBase}/messages`} className="mt-4 inline-flex min-h-12 items-center rounded-full bg-primary px-5 font-semibold text-white">Open FLAME PH Messages</a>
    </section>
  );
}
