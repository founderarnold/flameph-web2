import { NextResponse } from "next/server";
import { getSettings } from "@/lib/settings";
import { chatModes } from "@/lib/chat-switches";

/**
 * Phase 7 Step 10: tells MarketplacePH, NegosyoDepot and Manager's Pizza whether to show the FLAME PH "Message" and
 * "Call" links (Admin > Chat launch > Quick inbox). Public and read-only: it says only "off", "pilot" or "everyone",
 * and whether voice calls are on, the same as the public switch row. On "pilot" the FLAME PH page checks the person.
 */
export const revalidate = 300;

export async function GET() {
  const modes = chatModes(((await getSettings()) as Record<string, unknown>).chat_switches);
  return NextResponse.json({ links: modes.quick_inbox, calls: modes.voice_calls }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } });
}
