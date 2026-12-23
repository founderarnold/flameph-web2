"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";
import { addTeamNote } from "@/app/account/team-inbox-actions";
import { NOTE_MAX, TEAM_ERRORS, teamState, type BusinessChat } from "@/lib/team-inbox";

// The team's side of a business chat (0071): who else has it open and who is writing a reply right now, staff notes,
// and a refresh when someone takes over, hands over or adds a note. It uses the private channel "bizteam:<chat id>",
// which only the business's team may join (the customer can't). Nothing about "writing" is saved.

export type ShownNote = { id: string; who: string; text: string; at: string; event: boolean };
type Here = { u: string; name: string; writing: boolean };

const timeOf = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function TeamPanel(props: {
  conversationId: string; me: string; myName: string; notes: ShownNote[];
  /**
   * Who handles the chat, its branch, label and follow-up as this page shows them ("handler|branch|label|follow-up"):
   * a change from anyone refreshes the page.
   */
  shownState: string; children?: React.ReactNode;
}) {
  const { conversationId: conv, me, myName } = props;
  const shown = useRef(props.shownState);
  shown.current = props.shownState;
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [here, setHere] = useState<Here[]>([]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const chRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const writingRef = useRef(false);
  const idle = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!supabase) return;
    let stop = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (stop) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      const ch = supabase.channel(`bizteam:${conv}`, { config: { private: true, broadcast: { self: false }, presence: { key: me } } })
        .on("presence", { event: "sync" }, () => {
          const st = ch.presenceState<Here>();
          setHere(Object.values(st).map((v) => v[v.length - 1]).filter((h) => h && h.u !== me));
        })
        .on("broadcast", { event: "changed" }, () => router.refresh())
        // Someone took over, handed over, changed the branch, label or follow-up: this screen follows at once.
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations", filter: `id=eq.${conv}` }, (p) => {
          // Every new message also updates the chat row; only a change of what the panel shows reloads this page.
          if (teamState(p.new as Partial<BusinessChat>) !== shown.current) router.refresh();
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") void ch.track({ u: me, name: myName, writing: false });
        });
      chRef.current = ch;
    })();
    // "Writing a reply": typing in the chat's reply box (id "body") tells the team, and stops 6 seconds after the last key.
    const onInput = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t?.id !== "body" || !chRef.current) return;
      if (!writingRef.current) { writingRef.current = true; void chRef.current.track({ u: me, name: myName, writing: true }); }
      window.clearTimeout(idle.current);
      idle.current = window.setTimeout(() => { writingRef.current = false; void chRef.current?.track({ u: me, name: myName, writing: false }); }, 6000);
    };
    document.addEventListener("input", onInput);
    return () => {
      stop = true;
      document.removeEventListener("input", onInput);
      window.clearTimeout(idle.current);
      if (chRef.current) void supabase.removeChannel(chRef.current);
      chRef.current = null;
    };
  }, [supabase, conv, me, myName, router]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = note.trim();
    if (!body || saving) return;
    setSaving(true);
    const res = await addTeamNote(conv, body).catch(() => ({ ok: false as const, code: "failed" }));
    setSaving(false);
    if (!res.ok) { setErr(TEAM_ERRORS[res.code] ?? TEAM_ERRORS.failed); return; }
    setErr(null);
    setNote("");
    void chRef.current?.send({ type: "broadcast", event: "changed", payload: { u: me } });
    router.refresh();
  };

  const writers = here.filter((h) => h.writing);
  const viewers = here.filter((h) => !h.writing);
  const noteCount = props.notes.filter((n) => !n.event).length;

  return (
    <section aria-labelledby="team-h" className="card space-y-3 border-primary/30 p-3">
      <h2 id="team-h" className="sr-only">Team</h2>
      {props.children}
      <p className="min-h-5 text-sm" aria-live="polite">
        {writers.length > 0
          ? <span className="font-bold text-flame">✍️ {writers.map((h) => h.name).join(", ")} {writers.length === 1 ? "is" : "are"} writing a reply now</span>
          : viewers.length > 0
            ? <span className="text-muted">👀 {viewers.map((h) => h.name).join(", ")} also {viewers.length === 1 ? "has" : "have"} this chat open</span>
            : <span className="text-muted">Nobody else on the team has this chat open.</span>}
      </p>
      <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} className="rounded-xl bg-bg-soft">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3 font-semibold">
          <span>🔒 Staff notes{noteCount ? ` (${noteCount})` : ""} and history</span><span aria-hidden>{open ? "▲" : "▼"}</span>
        </summary>
        <div className="space-y-3 px-3 pb-3">
          <p className="text-xs text-muted">Only staff who can open this chat see these. The customer never does.</p>
          {props.notes.length === 0 ? <p className="text-sm text-muted">No notes yet.</p> : (
            <ol className="space-y-2">
              {props.notes.map((n) => (
                <li key={n.id} className={n.event ? "text-xs text-muted" : "rounded-xl border border-gold/40 bg-gold/10 p-2 text-sm"}>
                  {n.event ? <>↪ {n.text} · <time dateTime={n.at}>{timeOf(n.at)}</time></> : (
                    <><p className="text-xs font-bold">{n.who} · <time dateTime={n.at} className="font-normal text-muted">{timeOf(n.at)}</time></p><p className="whitespace-pre-wrap break-words">{n.text}</p></>
                  )}
                </li>
              ))}
            </ol>
          )}
          <form onSubmit={save} className="space-y-2">
            <label htmlFor="team-note" className="text-sm font-semibold">Add a staff note</label>
            <textarea id="team-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_MAX} rows={2}
              placeholder="e.g. Regular buyer. Promised delivery Friday." className="input min-h-12 w-full text-[16px]" />
            {err && <p role="alert" className="text-sm font-semibold text-danger">{err}</p>}
            <button className="btn btn-outline min-h-12 w-full" disabled={!note.trim() || saving}>{saving ? "Saving…" : "Save note (staff only)"}</button>
          </form>
        </div>
      </details>
    </section>
  );
}
