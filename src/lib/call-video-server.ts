import "server-only";
import { VIDEO_ENV, hasSessionId, looksLikeAppId, tidySetting, videoWhyFromStatus, type VideoWhy } from "@/lib/call-video";

// FLAME PH Chat calls, Phase 7 Step 15 piece 2: talking to the video and group call service (Cloudflare Realtime SFU)
// from the SERVER only. The App Secret is read from the server's settings and is never sent to a phone, saved, or
// written to a log. Phones will only ever talk to our own server, which talks to Cloudflare for them.

const CLOUDFLARE = "https://rtc.live.cloudflare.com/v1/apps";
/** Local test only (never on the live site): point at a stand-in service. */
const apiBase = () => (process.env.NODE_ENV !== "production" && process.env.CALL_VIDEO_TEST_API) || CLOUDFLARE;

const keys = () => {
  const appId = tidySetting(process.env[VIDEO_ENV.appId]);
  const secret = tidySetting(process.env[VIDEO_ENV.secret]);
  return appId && secret && looksLikeAppId(appId) ? { appId, secret } : null;
};

/** Are both settings filled in? (Only a real answer from Cloudflare proves they are right.) */
export const videoConfigured = () => keys() !== null;

/**
 * Admin test: ask Cloudflare to open one empty session (no camera, no microphone, nobody joins). Opening a session is
 * free; only video sent through it is counted. It closes by itself after a short time with nothing in it.
 * Returns the reason word and Cloudflare's answer number only.
 */
export async function testVideoService(): Promise<{ why: VideoWhy; status?: number }> {
  const k = keys();
  if (!k) return { why: "not_set" };
  try {
    const res = await fetch(`${apiBase()}/${encodeURIComponent(k.appId)}/sessions/new`, {
      method: "POST",
      headers: { authorization: `Bearer ${k.secret}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const why = videoWhyFromStatus(res.status);
    if (why !== "ok") { console.warn(`[call-video] test refused: HTTP ${res.status}`); return { why, status: res.status }; }
    return hasSessionId(await res.json().catch(() => null)) ? { why: "ok", status: res.status } : { why: "odd_answer", status: res.status };
  } catch (e) {
    console.warn(`[call-video] service not reachable: ${(e as Error)?.name ?? "error"}`);
    return { why: "no_answer" };
  }
}
