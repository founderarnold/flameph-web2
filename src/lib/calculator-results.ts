// Calculators Plus (database update 0062): saved calculator results. Pure functions, no imports from the server, so the
// browser, the shared result page and the tests use the same rules. Each calculator page reports its latest result to
// the page around it (FC.postResult: { calculator, lang, inputs, outputs }); these turn it into something to save,
// compare and show.

export const CALC_PLUS_MIN = 100;          // points earned in total; must match calculator_results_plus_add in 0062
export const MAX_SAVED = 60;               // per member; must match 0062
export const MAX_COMPARE = 3;

export type CalcValue = string | number | boolean | null;
export type CalcResult = { calculator: string; lang: "tl" | "en"; inputs: Record<string, CalcValue>; outputs: Record<string, CalcValue> };
export type SavedResult = CalcResult & { id: string; title: string; shared: boolean; created_at: string };

const ID = /^[a-z][a-z-]{1,40}$/;
const KEY = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;

/** Only plain values with plain names are kept (lists, like a cash-flow week table, are left out), at most 30 of each. */
function plain(o: unknown): Record<string, CalcValue> {
  const out: Record<string, CalcValue> = {};
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  for (const [k, v] of Object.entries(o as Record<string, unknown>).slice(0, 60)) {
    if (!KEY.test(k) || Object.keys(out).length >= 30) continue;
    if (typeof v === "number") { if (Number.isFinite(v)) out[k] = Math.round(v * 100) / 100; }
    else if (typeof v === "string") out[k] = v.slice(0, 80);
    else if (typeof v === "boolean" || v === null) out[k] = v;
  }
  return out;
}

/** A result message from a calculator page, cleaned; null when it isn't one. */
export function cleanResult(raw: unknown): CalcResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.calculator !== "string" || !ID.test(r.calculator)) return null;
  const outputs = plain(r.outputs);
  if (!Object.keys(outputs).length) return null;
  return { calculator: r.calculator, lang: r.lang === "en" ? "en" : "tl", inputs: plain(r.inputs), outputs };
}

/** "salesPerMonth" -> "Sales per month". */
export function labelFor(key: string): string {
  const words = key.replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim().toLowerCase();
  return words.replace(/\b(roi|ltv|cac|dso|aov|vat|ot|nd|km)\b/g, (w) => w.toUpperCase()).replace(/^./, (c) => c.toUpperCase());
}

const PESO = /(sales|cost|price|gain|profit|revenue|cash|amount|pay|wage|fee|budget|spend|investment|capex|quote|floor|gross|net|deduction|tax|share|total|overdue|inventory|monthly|yearly|capital|opening|collections|cac|ltv|aov|salvage|materials|overhead|fixed|varcost|rate|allow)/i;
const PCT = /(roi|margin|utilization|growth|percent|pct|altrate)/i;
const PLAIN = /(months|days|units|ratio|tocac|week|staff|customers|hours|runs|km|orders|demand|count)/i;

/** A value as a member reads it: pesos, a percent or a plain number. */
export function formatValue(key: string, v: CalcValue): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "string") return v;
  if (PCT.test(key) && !/months|payback/i.test(key)) return `${v.toLocaleString("en-PH", { maximumFractionDigits: 1 })}%`;
  if (PLAIN.test(key) && !/cost|fee|sales|price|wage/i.test(key)) return v.toLocaleString("en-PH", { maximumFractionDigits: 1 });
  if (PESO.test(key)) return `₱${v.toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;
  return v.toLocaleString("en-PH", { maximumFractionDigits: 2 });
}

/** Rows for a side-by-side comparison: every output any of the chosen results has, in the order first seen. */
export function compareRows(list: Pick<SavedResult, "outputs">[]): { key: string; label: string; values: string[] }[] {
  const keys: string[] = [];
  for (const r of list) for (const k of Object.keys(r.outputs)) if (!keys.includes(k)) keys.push(k);
  return keys.map((k) => ({ key: k, label: labelFor(k), values: list.map((r) => formatValue(k, r.outputs[k] ?? null)) }));
}

/** The address of a shared result. */
export const sharedResultPath = (id: string) => `/calc/r/${id}`;
