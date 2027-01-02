import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { openHref } from "@/lib/linked-threads";
import { LINK_PROBLEM_TEXT, LINK_SITE_NAMES, isLinkRef, isLinkSource, linkProblem, type LinkProblem } from "@/lib/partner-links";

export const metadata = { title: "Open chat", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Phase 7 Step 10: a "Message" or "Call" link from MarketplacePH, NegosyoDepot or Manager's Pizza. Signed out: sign in
 * first and come back here. Then open the FLAME PH chat with the same person (start_linked_chat, 0079), or explain why
 * not. A Call link only gets the chat ready ("Tap Call"); it never starts the call. One exception (0089): when this same
 * member tapped Call in WeCare in the last two minutes, which only WeCare's server can say, the chat page rings straight away (CareCallStart).
 * "Answer" in WeCare comes here with ?answer=1: when a call in this chat is ringing for me right now, the chat page answers it (VoiceCall).
 */
export default async function PartnerLinkPage({ params, searchParams }: { params: Promise<{ source: string; ref: string }>; searchParams: Promise<{ call?: string; answer?: string }> }) {
  const { source, ref: rawRef } = await params;
  const sp = await searchParams;
  const ref = decodeURIComponent(rawRef);
  if (!isLinkSource(source) || !isLinkRef(ref)) notFound();
  const call = sp.call === "1";
  const answer = source === "wecare" && !call && sp.answer === "1";
  const here = `/messages/link/${source}/${encodeURIComponent(ref)}${call ? "?call=1" : answer ? "?answer=1" : ""}`;
  const { supabase, user } = await requireUser(here);
  const sw = await myChatSwitches(supabase, user.id);
  let problem: LinkProblem | null = null;
  let chat: string | null = null;
  if (!sw.on.quick_inbox && source !== "wecare") problem = "off";
  else {
    const { data, error } = await supabase.rpc("start_linked_chat", { p_source: source, p_ref: ref });
    if (error || typeof data !== "string") problem = linkProblem(error?.message);
    else chat = data;
  }
  if (chat && answer) {
    // Row level security: only my own calls. Found nothing (they hung up)? The chat opens, where the missed call is listed.
    const { data } = await supabase.from("calls").select("id").eq("conversation_id", chat).eq("callee_id", user.id).eq("status", "ringing")
      .gt("started_at", new Date(Date.now() - 60_000).toISOString()).order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (data) redirect(`/messages/${chat}?from=${source}&answer=${data.id}#latest`);
  }
  if (chat) redirect(`/messages/${chat}?from=${source}${call && sw.on.voice_calls ? "&call=ready" : ""}#latest`);

  // My own row for this chat (row level security: only mine) gives the "Back to the other site" link.
  const { data: mine } = await supabase.from("linked_threads").select("path").eq("user_id", user.id).eq("source", source).eq("ref", ref).maybeSingle();
  const back = source === "wecare" ? openHref(source, "/") : mine?.path ? openHref(source, mine.path as string) : null;
  const site = LINK_SITE_NAMES[source];
  return (
    <div className="mx-auto max-w-md space-y-4 py-6">
      <h1 className="text-2xl font-bold">{call ? "Call on FLAME PH" : "Message on FLAME PH"}</h1>
      <p role="status" className="card p-4 text-base" data-link-problem={problem ?? undefined}>{LINK_PROBLEM_TEXT[problem ?? "failed"]}</p>
      <div className="grid gap-2">
        {back && <a href={back} className="btn btn-primary min-h-12 w-full">Back to the chat on {site}</a>}
        <Link href="/messages" className="btn btn-outline min-h-12 w-full">Go to my FLAME PH Messages</Link>
      </div>
    </div>
  );
}
