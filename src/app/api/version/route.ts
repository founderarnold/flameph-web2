import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Which version of the site is live (the GitHub commit Vercel built), so open phones can load a newer one. */
export function GET() {
  return NextResponse.json({ sha: process.env.VERCEL_GIT_COMMIT_SHA || "dev" }, { headers: { "Cache-Control": "no-store" } });
}
