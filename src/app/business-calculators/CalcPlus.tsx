"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CALC_PLUS_MIN, compareRows, MAX_COMPARE, MAX_SAVED, type CalcResult, type SavedResult } from "@/lib/calculator-results";
import { checkPoints } from "@/components/points/PointsPop";
import { deleteCalcResult, saveCalcResult, shareCalcResult } from "./actions";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });

/**
 * Calculators Plus (0062), under the calculator: save the result to the member's FLAME PH account, compare up to 3
 * results of the same calculator side by side, and share one as a link with a FLAME PH picture. Below 100 points earned
 * it says how far the member is. The calculator itself stays free and keeps saving on the device as before.
 */
export function CalcPlus({ calculator, calculatorTitle, latest, earned, initial }: {
  calculator: string; calculatorTitle: string; latest: CalcResult | null; earned: number; initial: SavedResult[];
}) {
  const [list, setList] = useState(initial);
  const [pick, setPick] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const unlocked = earned >= CALC_PLUS_MIN;
  const mine = list.filter((r) => r.calculator === calculator);
  const chosen = mine.filter((r) => pick.includes(r.id));

  if (!unlocked) {
    const toGo = CALC_PLUS_MIN - earned;
    return (
      <section className="card mt-4 p-5" data-calc-plus="locked">
        <p className="text-sm font-bold uppercase text-flame-strong">Calculators Plus</p>
        <h2 className="mt-1 text-lg font-extrabold">I-save sa account, ikumpara ang 3, at i-share</h2>
        <p className="mt-1 text-muted">Bukas kapag umabot ka ng {CALC_PLUS_MIN} reward points. May {earned} ka na, {toGo} pa.</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Progress to Calculators Plus" aria-valuemin={0} aria-valuemax={CALC_PLUS_MIN} aria-valuenow={Math.max(0, earned)}>
          <div className="h-full rounded-full bg-flame" style={{ width: `${Math.max(3, Math.min(100, Math.round((earned / CALC_PLUS_MIN) * 100)))}%` }} />
        </div>
        <Link href="/account/rewards#points-tips" className="mt-3 inline-block font-semibold text-primary underline">Paano kumita ng points</Link>
      </section>
    );
  }

  const save = () => start(async () => {
    setMsg("");
    const res = await saveCalcResult(latest, title || `${calculatorTitle}, ${day(new Date().toISOString())}`);
    if (!res.ok) { setMsg(res.error); return; }
    setList((l) => [res.saved, ...l]);
    setTitle("");
    setMsg("Na-save sa account mo.");
    checkPoints();
  });
  const remove = (id: string) => start(async () => {
    if (await deleteCalcResult(id)) { setList((l) => l.filter((r) => r.id !== id)); setPick((p) => p.filter((x) => x !== id)); }
    else setMsg("Hindi na-delete. Subukan ulit.");
  });
  const share = (r: SavedResult) => start(async () => {
    setMsg("");
    const path = await shareCalcResult(r.id);
    if (!path) { setMsg("Hindi ma-share ngayon. Subukan ulit."); return; }
    setList((l) => l.map((x) => (x.id === r.id ? { ...x, shared: true } : x)));
    const url = `${window.location.origin}${path}`;
    const text = `${r.title}: my ${calculatorTitle} result on FLAME PH. Free business calculators for Filipino MSMEs.`;
    try {
      if (typeof navigator.share === "function") { await navigator.share({ title: r.title, text, url }); return; }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setMsg("Nakopya ang link. I-paste sa Messenger o Viber.");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setMsg(url);
    }
  });
  const toggle = (id: string) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_COMPARE ? p : [...p, id]));

  return (
    <section className="card mt-4 p-5" data-calc-plus="open">
      <p className="text-sm font-bold uppercase text-flame-strong">Calculators Plus · unlocked</p>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor="calc-title" className="label">Pangalan ng resulta (opsyonal)</label>
          <input id="calc-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={`${calculatorTitle}, ${day(new Date().toISOString())}`} className="input" />
        </div>
        <button type="button" onClick={save} disabled={!latest || pending || list.length >= MAX_SAVED} className="btn btn-primary min-h-11">I-save sa account</button>
      </div>
      {!latest && <p className="mt-1 text-sm text-muted">Punan muna ang calculator, saka i-save ang resulta.</p>}
      <p role="status" aria-live="polite" className="mt-2 text-sm font-semibold empty:hidden">{msg}</p>

      <h3 className="mt-4 font-bold">Mga na-save mo sa {calculatorTitle}</h3>
      {mine.length === 0 ? <p className="mt-1 text-sm text-muted">Wala pa. I-save ang resulta para maikumpara mo mamaya.</p> : (
        <ul className="mt-2 divide-y divide-line">
          {mine.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2" data-saved-result>
              <label className="flex min-h-11 flex-1 items-center gap-2">
                <input type="checkbox" checked={pick.includes(r.id)} onChange={() => toggle(r.id)} disabled={!pick.includes(r.id) && pick.length >= MAX_COMPARE} />
                <span><span className="font-semibold">{r.title}</span> <span className="text-sm text-muted">{day(r.created_at)}{r.shared ? " · shared" : ""}</span></span>
              </label>
              <button type="button" onClick={() => share(r)} disabled={pending} className="btn btn-outline min-h-11 px-3 text-sm">Share</button>
              <button type="button" onClick={() => remove(r.id)} disabled={pending} className="btn btn-ghost min-h-11 px-3 text-sm">Delete</button>
            </li>
          ))}
        </ul>
      )}
      {mine.length > 1 && <p className="mt-1 text-sm text-muted">Pumili ng hanggang {MAX_COMPARE} para ikumpara.</p>}

      {chosen.length >= 2 && (
        <div className="mt-4 overflow-x-auto" data-calc-compare>
          <table className="w-full min-w-[420px] text-left text-[15px]">
            <thead className="border-b border-line bg-bg-soft">
              <tr><th className="px-3 py-2">Resulta</th>{chosen.map((r) => <th key={r.id} className="px-3 py-2">{r.title}</th>)}</tr>
            </thead>
            <tbody>
              {compareRows(chosen).map((row) => (
                <tr key={row.key} className="border-b border-line last:border-0">
                  <td className="px-3 py-2 font-semibold">{row.label}</td>
                  {row.values.map((v, i) => <td key={i} className="px-3 py-2 tabular-nums">{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
