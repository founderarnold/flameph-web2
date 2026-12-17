// Errors that mean the phone lost the page while it was still downloading (weak signal, the phone going to sleep, or a
// new version of the site going live at that moment), not a bug in the page. Seen on the signed-in Home on 16 Dec 2026:
// "TypeError: network error" (Chrome on Android) and "TypeError: Error in input stream". Safari says "Load failed",
// Firefox "NetworkError…", Chrome "Failed to fetch"; a missing piece of the site after an update says "ChunkLoadError".
const NETWORK = /network ?error|failed to fetch|load failed|input stream|chunkloaderror|loading (css )?chunk|fetch failed|connection (closed|reset)|the network connection was lost/i;

// A page opened before a new version went live, then moved on (for example the redirect after Save on an admin page), asks
// the site for pieces of the old version that no longer exist. The page's loader then fails inside its own file
// (/_next/static/chunks/webpack-….js) with "e[o] is not a function". Seen on Admin → Communities on 17 Dec 2026, three
// minutes after an update went live. Loading the page again fetches the new version and fixes it.
const OLD_VERSION = /is not a function|cannot read properties of undefined \(reading 'call'\)|undefined is not an object \(evaluating '[^']*\.call'\)/i;
const LOADER_FILE = /\/_next\/static\/chunks\/webpack-[\w-]*\.js/;

export function isNetworkError(err: unknown): boolean {
  if (!err) return false;
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  if (NETWORK.test(text)) return true;
  const stack = err instanceof Error ? String(err.stack ?? "") : "";
  return OLD_VERSION.test(text) && LOADER_FILE.test(`${text}\n${stack.split("\n").slice(0, 3).join("\n")}`);
}

/** Automatic reloads allowed per page in one minute, so a page that really is broken never reloads forever. */
export const AUTO_RELOADS_PER_MINUTE = 2;

/** True when this page may reload itself again now; remembers the reload. `store` is sessionStorage in the browser. */
export function mayAutoReload(store: Pick<Storage, "getItem" | "setItem"> | null, path: string, now = Date.now()): boolean {
  if (!store) return false;
  const key = `flAutoReload:${path}`;
  let times: number[] = [];
  try { times = (JSON.parse(store.getItem(key) ?? "[]") as number[]).filter((t) => typeof t === "number" && now - t < 60000); } catch { times = []; }
  if (times.length >= AUTO_RELOADS_PER_MINUTE) return false;
  try { store.setItem(key, JSON.stringify([...times, now])); } catch { return false; }
  return true;
}
