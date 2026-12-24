import { capLine, RELAY_STATE_TEXT, WARN_STEPS, type RelayState } from "@/lib/call-relay";

// Admin > Chat launch, Step 8: this month's call helper spending against the cap, with the 50 / 75 / 90% marks and
// which warnings went out. Numbers only.
export function SpendMeter({ used, cap, pct, state, warned }: { used: number; cap: number; pct: number; state: RelayState; warned: Record<string, string> }) {
  const fill = Math.max(0, Math.min(100, pct));
  const tone = state === "reached" || state === "unknown" ? "bg-red-600" : fill >= 90 ? "bg-orange-500" : fill >= 50 ? "bg-amber-500" : "bg-green-600";
  const sent = [...WARN_STEPS, 100].filter((s) => String(s) in warned);
  return (
    <div className="space-y-2 rounded-lg border border-line p-3" data-spend-meter data-spend-state={state}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-muted">This month (estimate, on the safe side)</p>
        <p className="text-xl font-extrabold tabular-nums" data-helper-used>{capLine(used, cap)}</p>
      </div>
      <div className="relative h-4 overflow-hidden rounded-full bg-line" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fill)} aria-label="Share of the monthly cap used">
        <div className={`h-full ${tone}`} style={{ width: `${Math.max(fill, fill > 0 ? 2 : 0)}%` }} />
        {WARN_STEPS.map((s) => <span key={s} aria-hidden className="absolute top-0 h-full w-0.5 bg-white/90" style={{ left: `${s}%` }} />)}
      </div>
      <div className="relative h-4 text-[11px] text-muted" aria-hidden>
        <span className="absolute left-0">₱0</span>
        {WARN_STEPS.map((s) => <span key={s} className="absolute -translate-x-1/2" style={{ left: `${s}%` }}>{s}%</span>)}
      </div>
      <p className={`text-sm font-semibold ${state === "reached" || state === "unknown" ? "text-red-700" : ""}`} data-spend-text>
        {state === "reached" || state === "unknown" ? "⛔ " : fill >= 50 ? "⚠️ " : "✅ "}{RELAY_STATE_TEXT[state]}
      </p>
      <p className="text-xs text-muted" data-spend-warned>
        Warnings sent this month: {sent.length ? sent.map((s) => (s === 100 ? "cap reached" : `${s}%`)).join(", ") : "none yet"}.
      </p>
    </div>
  );
}
