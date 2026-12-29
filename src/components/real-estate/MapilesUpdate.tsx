"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StepResult } from "@/lib/mapiles-sync-server";

const PROBLEM: Record<string, string> = {
  busy: "An update is already running. Please wait a few minutes, then look again.", off: "Automatic posting is off.", needs_broker: "Fill in the broker details first. They must not be expired.",
  mapiles_down: "mapiles.ai is not answering properly right now, so nothing was taken down. Please try again later.",
};
const n = (x: number) => x.toLocaleString("en-PH");

/** "Update from mapiles.ai now": walks through the whole list in short steps and shows how far it is. */
export function MapilesUpdate({ step, start }: { step: (run: string, from: number) => Promise<StepResult>; start: boolean }) {
  const router = useRouter(), began = useRef(false);
  const [state, setState] = useState<{ at: number; total: number } | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const run = useCallback(async () => {
    if (began.current) return;
    began.current = true; setSaid(null); setState({ at: 0, total: 0 });
    const id = `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let from = 0, misses = 0;
    for (;;) {
      const r = await step(id, from).catch(() => null);
      // A weak signal: the step may still be busy on the server, so wait for it, then ask for the same step again.
      if (!r && ++misses < 4) { await new Promise((f) => setTimeout(f, 20_000)); continue; }
      if (!r?.ok) { setSaid({ ok: false, text: PROBLEM[r && !r.ok ? r.problem : ""] ?? "The update stopped. Press the button to go on. What was saved stays." }); break; }
      misses = 0;
      if (r.next === null) { const x = r.sums; setSaid({ ok: true, text: `Done. ${n(x.added)} new, ${n(x.changed)} changed, ${n(x.closed)} no longer available. ${n(x.live)} are on the website and ${n(x.waiting)} wait for you.${x.failed ? ` ${n(x.failed)} pages could not be read.` : ""}` }); break; }
      from = r.next; setState({ at: from, total: r.total });
    }
    began.current = false; setState(null); router.refresh();
  }, [router, step]);
  useEffect(() => {
    if (!start) return;
    window.history.replaceState(null, "", window.location.pathname);
    void run();
  }, [start, run]);
  const part = state?.total ? Math.round((state.at / state.total) * 100) : 0;
  return (
    <div data-mapiles-update={state ? "busy" : "ready"}>
      <button type="button" onClick={run} disabled={Boolean(state)} className="btn btn-primary min-h-12 w-full sm:w-auto">{state ? <><span className="btn-spinner" aria-hidden /> Updating…</> : "Update from mapiles.ai now"}</button>
      {state && <div className="mt-3"><div role="progressbar" aria-label="Update from mapiles.ai" aria-valuemin={0} aria-valuemax={100} aria-valuenow={part} className="h-3 overflow-hidden rounded-full bg-bg-soft"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(3, part)}%` }} /></div>
        <p className="mt-1 text-[15px]" role="status">{state.total ? `${n(state.at)} of ${n(state.total)} properties. ` : ""}Please keep this page open for a few minutes.</p></div>}
      {said && <p role={said.ok ? "status" : "alert"} className={`mt-3 rounded-xl px-4 py-3 font-semibold ${said.ok ? "bg-ok-soft text-ok" : "bg-warn-soft"}`}>{said.text}</p>}
    </div>
  );
}
