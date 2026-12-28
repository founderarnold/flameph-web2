// Reads one file from an address the caller already checked. No redirects are followed, and it stops at a time and size
// limit. Null when anything is off. No imports, so the tests run it directly.
export async function fetchLimited(url: string, o: { max: number; type: RegExp; ms: number }, get: typeof fetch = fetch): Promise<Uint8Array | null> {
  try {
    const r = await get(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(o.ms) });
    if (r.status !== 200 || !r.body || !o.type.test(r.headers.get("content-type") ?? "") || Number(r.headers.get("content-length") ?? 0) > o.max) {
      await r.body?.cancel();
      return null;
    }
    const parts: Uint8Array[] = [];
    let size = 0;
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > o.max) { await reader.cancel(); return null; }
      parts.push(value);
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
  } catch {
    return null;
  }
}
