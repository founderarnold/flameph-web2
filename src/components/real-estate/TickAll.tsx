"use client";
/** Ticks (or unticks) every box with this name in the same form. */
export function TickAll({ name, label }: { name: string; label: string }) {
  return (
    <button type="button" className="btn btn-outline min-h-12" onClick={(e) => {
      const boxes = [...(e.currentTarget.form?.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"]`) ?? [])], all = boxes.every((b) => b.checked);
      for (const b of boxes) b.checked = !all;
    }}>{label}</button>
  );
}
