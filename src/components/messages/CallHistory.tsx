import Link from "next/link";
import { Avatar } from "@/components/ui";
import { callLineFor, type CallLog } from "@/lib/call-lines";

// The call history list (Calls page), redrawn like WhatsApp and Viber (25 Dec 2026): All and Missed tabs, calls grouped
// by day, the person's photo with a small arrow (↗ you called, ↙ they called, red = missed), and a green 📞 button.

const TZ = "Asia/Manila";
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
/** "Today", "Yesterday", or "Mon, Dec 22", like the call lists of WhatsApp and Viber. */
function dayLabel(iso: string) {
  const k = dayKey(iso);
  if (k === dayKey(new Date().toISOString())) return "Today";
  if (k === dayKey(new Date(Date.now() - 864e5).toISOString())) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-PH", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
}

/** The list itself. `names` and `photos` are by member id. */
export function CallHistory({ calls, me, show, missedCount, names, photos }: {
  calls: CallLog[]; me: string; show: "all" | "missed"; missedCount: number;
  names: Record<string, string>; photos: Record<string, string | null>;
}) {
  // Calls grouped by day (Today, Yesterday, then dates), newest first.
  const days: { label: string; list: CallLog[] }[] = [];
  for (const c of calls) {
    const label = dayLabel(c.started_at);
    if (days[days.length - 1]?.label !== label) days.push({ label, list: [] });
    days[days.length - 1].list.push(c);
  }
  const tab = (key: "all" | "missed", label: string) => (
    <Link href={key === "all" ? "/messages/calls" : "/messages/calls?show=missed"} aria-current={show === key ? "page" : undefined} data-calls-tab={key}
      className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-4 text-sm font-bold ${show === key ? "border-primary bg-primary text-primary-fg" : "border-line hover:border-primary"}`}>
      {label}
    </Link>
  );

  return (
    <>
      <nav aria-label="Show calls" className="flex gap-2">
        {tab("all", "All")}
        {tab("missed", missedCount ? `Missed · ${missedCount}` : "Missed")}
      </nav>
      {calls.length === 0 ? (
        <p className="card p-4 text-sm text-muted">{show === "missed" ? "No missed calls. 🎉" : "No calls yet. Open a chat and tap 📞 Call."}</p>
      ) : days.map((d) => (
        <section key={d.label} aria-label={d.label} className="space-y-1">
          <h2 className="px-1 text-sm font-bold text-muted">{d.label}</h2>
          <ul className="card divide-y divide-line p-0" aria-label={`Calls, ${d.label}`}>
            {d.list.map((c) => {
              const other = c.caller_id === me ? c.callee_id : c.caller_id;
              const name = names[other] ?? "FLAME PH member";
              const line = callLineFor(c, me, name);
              const chat = `/messages/${c.conversation_id}`;
              return (
                <li key={c.id} data-call-row={line.tone} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                  <Link href={chat} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl hover:bg-bg-soft" aria-label={`Open chat with ${name}`}>
                    <span className="relative shrink-0">
                      <Avatar name={name} src={photos[other] ?? null} size={48} />
                      <span aria-hidden className={`absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full border-2 border-card text-[10px] font-bold text-white ${line.tone === "missed" ? "bg-danger" : line.way === "out" ? "bg-primary" : "bg-ok"}`}>
                        {line.way === "out" ? "↗" : "↙"}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate font-bold ${line.tone === "missed" ? "text-danger" : ""}`}>{name}</span>
                      <span className={`block truncate text-sm ${line.tone === "missed" ? "font-semibold text-danger" : "text-muted"}`}>
                        <span className="sr-only">{line.way === "out" ? "You called. " : "They called. "}</span>
                        {line.text}
                      </span>
                      <span className="block text-xs text-muted">{timeOf(c.started_at)}</span>
                    </span>
                  </Link>
                  <Link href={`${chat}?from=list&call=ready#write`} data-call-again
                    className="grid size-12 shrink-0 place-items-center rounded-full bg-ok-soft text-xl text-ok hover:bg-ok hover:text-white"
                    aria-label={`${line.callBack ? "Call back" : "Call"} ${name}`} title={line.callBack ? "Call back" : "Call"}><span aria-hidden>📞</span></Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
