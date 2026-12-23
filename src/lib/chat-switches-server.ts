import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSettings } from "@/lib/settings";
import { anyPilot, chatModes, switchesFor, type ChatModes, type ChatSwitchesOn } from "@/lib/chat-switches";

export type MyChatSwitches = { modes: ChatModes; on: ChatSwitchesOn; pilot: boolean };

/**
 * The chat switches for the signed-in member (0073). Reads the public "chat_switches" settings row (cached; saving in
 * Admin > Chat launch refreshes it at once). Only when a switch is set to "pilot" does it also ask the database whether
 * this member is in the pilot: their own roster row, read with their own session (row level security). Before 0073:
 * no row and no roster table, so every phase is on for everyone and measuring is off (today's chat).
 */
export const myChatSwitches = cache(async (supabase: SupabaseClient | null, userId: string | null): Promise<MyChatSwitches> => {
  const settings = (await getSettings()) as Record<string, unknown>;
  const modes = chatModes(settings.chat_switches);
  let pilot = false;
  if (anyPilot(modes) && supabase && userId) {
    const { data, error } = await supabase.from("chat_pilot_members").select("user_id").eq("user_id", userId).is("removed_at", null).maybeSingle();
    pilot = !error && Boolean(data);
  }
  return { modes, on: switchesFor(modes, pilot), pilot };
});
