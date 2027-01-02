// What WeCare may send to /api/ecosystem/care-connect. Plain logic, no imports, so tests can run it directly.
export type CarePair = { one: string; two: string; ref: string };
export type CareResult = "connected" | "unchanged" | "blocked" | "not_active" | "invalid" | "unknown_member" | "off" | "failed";
const SUB = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const REF = /^care-[0-9a-f]{40}$/;
/** At most 20 pairs a call; anything that is not exactly two codes and a pair code is left out. */
export function cleanPairs(raw: unknown): CarePair[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).flatMap((r) => {
    const { one, two, ref } = (r ?? {}) as Record<string, unknown>;
    return typeof one === "string" && typeof two === "string" && typeof ref === "string" && SUB.test(one) && SUB.test(two) && one !== two && REF.test(ref) ? [{ one, two, ref }] : [];
  });
}
