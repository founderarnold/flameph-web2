import Link from "next/link";
import { CountBadge } from "@/components/ui";

/** "Magandang umaga" before noon, "hapon" until 6 PM, then "gabi", by Manila time. */
export function greeting(now = new Date()): string {
  const h = Number(now.toLocaleString("en-US", { timeZone: "Asia/Manila", hour: "numeric", hour12: false })) % 24;
  return h < 12 ? "Magandang umaga" : h < 18 ? "Magandang hapon" : "Magandang gabi";
}

const ACTIONS = [
  { key: "messages", href: "/messages", icon: "💬", label: "Messages", help: "Inquiries and orders" },
  { key: "members", href: "/members", icon: "🤝", label: "Find members", help: "Message a supplier or buyer" },
  { key: "group", href: "/group-order", icon: "🛒", label: "Group Order", help: "Buy together, save more" },
  { key: "inbox", href: "/workspace/inbox", icon: "📥", label: "Inbox", help: "Leads and updates" },
] as const;

/**
 * Top of the signed-in Home (owner, 14 Dec 2026): a greeting, today's date, and four big quick actions with live counts,
 * so messages, inquiries and orders are one tap away on phones and computers.
 */
export function HomeHello({ first, unread, inbox }: { first?: string; unread: number; inbox: number }) {
  const today = new Date().toLocaleDateString("en-PH", { timeZone: "Asia/Manila", weekday: "long", month: "long", day: "numeric" });
  const count = { messages: unread, inbox, members: 0, group: 0 } as const;
  const waiting = unread + inbox;
  return (
    <section aria-labelledby="home-hello-h" data-home="hello" className="overflow-hidden rounded-2xl bg-gradient-to-br from-primary via-[#0a3fa8] to-[#1d5fd6] p-4 text-white shadow-md sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-white/80">{today}</p>
      <h2 id="home-hello-h" className="mt-1 text-xl font-extrabold sm:text-2xl">{greeting()}{first ? `, ${first}` : ""}! <span aria-hidden>🔥</span></h2>
      <p className="mt-1 text-sm text-white/90">
        {waiting > 0 ? `You have ${waiting} thing${waiting === 1 ? "" : "s"} waiting for you.` : "Here's what's new in business today."}
      </p>
      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ACTIONS.map((a) => (
          <li key={a.key}>
            <Link prefetch={false} href={a.href} data-home-action={a.key}
              className="relative flex h-full min-h-16 flex-col justify-center rounded-xl bg-white/12 p-3 ring-1 ring-white/20 transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
              aria-label={count[a.key] ? `${a.label}, ${count[a.key]} new` : a.label}>
              <span className="flex items-center gap-2 font-bold"><span aria-hidden className="text-lg">{a.icon}</span>{a.label}</span>
              <span className="mt-0.5 text-xs text-white/80">{a.help}</span>
              {count[a.key] > 0 && <span aria-hidden className="absolute right-2 top-2"><CountBadge count={count[a.key]} label="new" /></span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
