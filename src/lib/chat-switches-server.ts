import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSettings } from "@/lib/settings";
import { anyPaid, anyPilot, chatModes, paidRulesReady, switchesFor, type ChatModes, type ChatSwitchesOn } from "@/lib/chat-switches";

export type MyChatSwitches = { modes: ChatModes; on: ChatSwitchesOn; pilot: boolean; paid: boolean };

/**
 * The chat switches for the signed-in member (0073). Reads the public "chat_switches" settings row (cached; saving in
 * Admin > Chat launch refreshes it at once). Only when a switch is set to "pilot" does it also ask the database whether
 * this member is in the pilot: their own roster row, read with their own session (row level security). Video and group
 * calls (0080) also ask whether the member is on a paid tier right now (my_call_allowance). Before 0073:
 * no row and no roster table, so every phase is on for everyone and measuring is off (today's chat).
 */
export const myChatSwitches = cache(async (supabase: SupabaseClient | null, userId: string | null): Promise<MyChatSwitches> => {
  const settings = (await getSettings()) as Record<string, unknown>;
  const modes = chatModes(settings.chat_switches, paidRulesReady(settings));
  let pilot = false;
  if (anyPilot(modes) && supabase && userId) {
    const { data, error } = await supabase.from("chat_pilot_members").select("user_id").eq("user_id", userId).is("removed_at", null).maybeSingle();
    pilot = !error && Boolean(data);
  }
  // Video and group calls (0080): only when one of them is not Off, ask the database whether this member is paid now.
  let paid = false;
  if (anyPaid(modes) && supabase && userId) {
    const { data, error } = await supabase.rpc("my_call_allowance");
    paid = !error && Boolean((data as { paid?: boolean } | null)?.paid);
  }
  return { modes, on: switchesFor(modes, pilot, paid), pilot, paid };
});
