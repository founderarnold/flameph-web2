// FLAME PH Chat calls, Phase 7 Step 15 piece 2: the paid video and group call service (Cloudflare Realtime SFU).
// Shared words and small helpers only (no secrets here). The server part is call-video-server.ts.
// - The two settings live only on the server (Vercel > flameph-web2 > Settings > Environment Variables).
// - Calls are labelled "Encrypted in transit" (CALL_PRIVACY_LABEL), never "end-to-end encrypted".

export const VIDEO_ENV = { appId: "CLOUDFLARE_REALTIME_APP_ID", secret: "CLOUDFLARE_REALTIME_APP_SECRET" } as const;

/** Why the video service check failed, as a word that is safe to show an admin (never the secret). */
export type VideoWhy = "ok" | "not_set" | "wrong_secret" | "wrong_app_id" | "refused" | "no_answer" | "odd_answer";

/** Tidy a pasted value: spaces, quotes around it, or a pasted "Bearer " in front are removed. */
export const tidySetting = (v: string | undefined | null) =>
  (v ?? "").trim().replace(/^["']|["']$/g, "").replace(/^Bearer\s+/i, "").trim();

/** An App ID looks like 32 letters and numbers. Anything else is not sent to Cloudflare. */
export const looksLikeAppId = (v: string) => /^[A-Za-z0-9_-]{8,128}$/.test(v);

/** Cloudflare's answer number -> our reason word. */
export function videoWhyFromStatus(status: number): VideoWhy {
  if (status >= 200 && status < 300) return "ok";
  if (status === 401 || status === 403) return "wrong_secret";
  if (status === 404) return "wrong_app_id";
  return "refused";
}

/** A good answer from "start a session" carries a sessionId. We only check it is there; it is never shown. */
export const hasSessionId = (j: unknown) =>
  Boolean(j && typeof j === "object" && typeof (j as { sessionId?: unknown }).sessionId === "string" && (j as { sessionId: string }).sessionId.length > 0);

/** What the admin reads for each result, in plain words. */
export const VIDEO_TEST_TEXT: Record<VideoWhy | "admins_only", string> = {
  ok: "The video service works. Cloudflare accepted both settings. (Nothing was turned on for members.)",
  not_set: "The two video settings are not on the website yet. In Vercel > flameph-web2 > Settings > Environment Variables, add CLOUDFLARE_REALTIME_APP_ID and CLOUDFLARE_REALTIME_APP_SECRET for Production, then Redeploy.",
  wrong_secret: "Cloudflare said the secret does not match (answer 401/403). In Vercel, re-copy CLOUDFLARE_REALTIME_APP_SECRET: it is the App Secret of the Serverless SFU app (Cloudflare > Realtime > Serverless SFU). It is not the TURN key's secret or your account API token. Then Redeploy.",
  wrong_app_id: "Cloudflare does not know that app (answer 404). In Vercel, re-copy CLOUDFLARE_REALTIME_APP_ID: the App ID of the Serverless SFU app, not the TURN key ID or your account ID. Then Redeploy.",
  refused: "Cloudflare said no for another reason. Check the Serverless SFU app is still there in Cloudflare > Realtime.",
  no_answer: "Cloudflare did not answer within 5 seconds. Please try again in a minute.",
  odd_answer: "Cloudflare answered, but not in the expected way. Please send this message to the developer.",
  admins_only: "Only the founder and admins can run this test.",
};
