"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isComplaintReason } from "@/lib/chat-switches";

/**
 * "Something wrong with chat?" during the pilot (0073). A fixed reason and an optional short note, saved with the
 * member's own session; the database keeps it only while pilot measuring is on for them (at most 5 a day).
 */
export async function reportChatProblem(fd: FormData) {
  const { supabase } = await requireUser("/messages");
  const reason = fd.get("reason");
  const note = typeof fd.get("note") === "string" ? String(fd.get("note")).trim().slice(0, 300) : "";
  if (!isComplaintReason(reason)) redirect("/messages?problem=pick#chat-problem");
  const { error } = await supabase.rpc("log_chat_complaint", { p_reason: reason, p_note: note || null });
  redirect(`/messages?problem=${error ? (error.message.includes("too_many") ? "many" : "failed") : "sent"}#chat-problem`);
}
