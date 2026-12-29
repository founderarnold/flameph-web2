// Saved properties and the side-by-side view. No imports, so tests can run it directly.
export const SAVED_PATH = "/real-estate-for-msmes/properties/saved";
export const COMPARE_PATH = "/real-estate-for-msmes/properties/compare";
export const SAVED_MAX = 30;
export const COMPARE_MAX = 3;

const CODE = /^RE-\d{4,6}$/;
/** Clean property numbers, without repeats, from what a phone kept or a link carries. Broken data is an empty list. */
export const codes = (v: unknown, max: number): string[] => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x).trim().toUpperCase()).filter((x) => CODE.test(x)))].slice(0, max);
export function readSavedCodes(raw: string | null): string[] {
  try { return codes(JSON.parse(raw ?? "[]"), SAVED_MAX); } catch { return []; }
}
/** The newest saved comes first. */
export const toggleCode = (list: string[], code: string): string[] => (list.includes(code) ? list.filter((x) => x !== code) : codes([code, ...list], SAVED_MAX));
export const compareCodes = (v: string | string[] | undefined): string[] => codes(String(Array.isArray(v) ? v[0] : v ?? "").split(","), COMPARE_MAX);
export const compareHref = (list: string[]) => `${COMPARE_PATH}?p=${list.slice(0, COMPARE_MAX).join(",")}`;

/** One row for each fact that at least one property has. `same` is true when all have the same answer. */
export function compareRows(columns: [string, string][][]): { label: string; values: string[]; same: boolean }[] {
  const labels = [...new Set(columns.flatMap((c) => c.map(([l]) => l)))];
  return labels.map((label) => {
    const values = columns.map((c) => c.find(([l]) => l === label)?.[1] ?? "Not stated");
    return { label, values, same: new Set(values).size === 1 };
  });
}
