// Checks what someone sent against a form from src/lib/forms.ts (or src/lib/buyer-form.ts). Shared by every form route.
import type { Field } from "@/lib/forms";
import { agentCode, prcNumber } from "@/lib/real-estate-roles";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MULTI = "; "; // MULTI_SEPARATOR in forms.ts

type Rule = { field: string; equals: string | string[] };
export const ruleMet = (rule: Rule, answers: Record<string, unknown>) => (Array.isArray(rule.equals) ? rule.equals.includes(String(answers[rule.field] ?? "")) : answers[rule.field] === rule.equals);
/** A follow-up question shows only when its trigger is itself showing and has the matching answer. */
export function fieldShows(f: Field, fields: Field[], answers: Record<string, unknown>): boolean {
  if (!f.showIf) return true;
  const parent = fields.find((x) => x.name === f.showIf!.field);
  return ruleMet(f.showIf, answers) && (!parent || fieldShows(parent, fields, answers));
}
export const fieldRequired = (f: Field, answers: Record<string, unknown>) => Boolean(f.required || (f.requiredIf && ruleMet(f.requiredIf, answers)));

/** The clean answers, or one plain sentence about what to fix. Unknown fields are dropped. */
export function cleanForm(fields: Field[], raw: Record<string, unknown>): { ok: true; clean: Record<string, string> } | { ok: false; error: string } {
  const clean: Record<string, string> = {};
  const bad = (error: string) => ({ ok: false as const, error });
  for (const f of fields) {
    if (!fieldShows(f, fields, raw)) continue;
    const v = typeof raw[f.name] === "string" ? (raw[f.name] as string).trim().slice(0, f.type === "textarea" || f.type === "multi" ? 4000 : 300) : "";
    if (!v) { if (fieldRequired(f, raw)) return bad(`Please fill in: ${f.label}`); continue; }
    if (f.type === "email" && !EMAIL_RE.test(v)) return bad("Please enter a valid email.");
    if (f.type === "url" && !/^https?:\/\//i.test(v)) return bad(`${f.label} must start with http:// or https://`);
    if (f.type === "multi") {
      // Ticked options arrive joined with MULTI; every one must be an allowed option.
      const picked = [...new Set(v.split(MULTI).map((o) => o.trim()).filter(Boolean))];
      if (!picked.every((o) => f.options?.includes(o))) return bad(`Please choose valid options for ${f.label}`);
      clean[f.name] = picked.join(MULTI);
      continue;
    }
    if (f.options && !f.options.includes(v)) return bad(`Please choose a valid option for ${f.label}`);
    if (f.money) {
      const n = Number(v.replace(/[₱,\s]/g, ""));
      if (!Number.isFinite(n) || n < 0 || n > 1e10) return bad(`${f.label}: type a plain amount, like 25000.`);
      clean[f.name] = String(Math.round(n));
      continue;
    }
    if (f.agentCode) {
      const code = agentCode(v);
      if (!code) return bad(`${f.label}: paste the mapiles.ai link that ends in ?ref= and a number, or type that number.`);
      clean[f.name] = code;
      continue;
    }
    if (f.prcNumber && !prcNumber(v)) return bad(`${f.label}: type the number as it is on the PRC ID.`);
    if (f.type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)))) return bad(`${f.label}: please choose a date.`);
    clean[f.name] = f.prcNumber ? prcNumber(v)! : v;
  }
  return { ok: true, clean };
}
