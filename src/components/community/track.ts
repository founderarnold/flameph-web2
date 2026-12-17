// Community Reach Phase 3: tell the website's server that a Join or Copy Link button was pressed. Fire and forget:
// never delays the button, sends no cookie, and does nothing if the browser can't send it.
export type Track = { id: string; place: "home" | "impact" };
export function sendCommunityClick(t: Track | undefined, kind: "join" | "copy") {
  if (!t || typeof window === "undefined") return;
  const body = JSON.stringify({ i: t.id, p: t.place, k: kind });
  try {
    if (navigator.sendBeacon?.("/api/communities/c", new Blob([body], { type: "application/json" }))) return;
  } catch { /* fall through */ }
  fetch("/api/communities/c", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true, credentials: "omit" }).catch(() => {});
}
