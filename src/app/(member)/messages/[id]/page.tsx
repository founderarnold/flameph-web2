import Link from "next/link";
import { investorProfiles } from "@/lib/feed-data";
import { InvestorBadge } from "@/components/feed/PostCard";
import { InvestorWarning } from "@/components/feed/InvestorWarning";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { Avatar, Notice } from "@/components/ui";
import { ChatRoom } from "@/components/messages/ChatRoom";
import { RecordCards } from "@/components/messages/RecordCards";
import { firstName, type RecordCard } from "@/lib/team-inbox";
import { setConversationSetting, type LiveMessage } from "@/app/account/message-actions";
import type { Reaction } from "@/components/messages/ChatExtras";
import { setBlock } from "@/app/account/people-actions";
import { memberCards } from "@/lib/people";
import { memberPhotos } from "@/lib/business-card";
import { noteText } from "@/lib/people-rules";
import { LIVE_COLS, LIVE_COLS_V3, MSG_ERRORS, TOPICS, isRequest, isTopic, myReadAt, otherMember, theirReadAt, topicText, type ChatSetting, type Conversation, type MessageTopic } from "@/lib/messages";
import { NO_MONEY_EN as NO_MONEY } from "@/lib/legal-text";
import { reportHref } from "@/components/feed/PostCard";
import { ChatLangPicker, ChatWordsProvider } from "@/components/messages/ChatLanguage";
import { getChatWords, translateConfigured } from "@/lib/chat-words-server";
import { LINK_SITE_NAMES, isLinkSource } from "@/lib/partner-links";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { CallNearSend } from "@/components/messages/VoiceCall";
import { CallSlotButton } from "@/components/messages/CallDock";
import { CareCallStart } from "@/components/messages/CareCallStart";
import { showCallButton } from "@/lib/calls";
import { CALL_LOG_COLS, type CallLog } from "@/lib/call-lines";

export const metadata = { title: "Conversation", robots: { index: false } };

const PAGE = 50;
const btn = "btn min-h-11 w-full px-3 text-sm";

/** One conversation: the messages, a reply box, and Block and Report for the other member, right here. */
export default async function ConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; note?: string; topic?: string; from?: string; call?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const here = `/messages/${id}`;
  const { supabase, user } = await requireUser(here);
  // Chat launch switches (0073): each phase can be off, on for the pilot only, or on for everyone.
  const sw = await myChatSwitches(supabase, user.id);
  // Phase 6: chat words in English, Taglish or Bisaya; Translate only in a business chat. Switched off: English.
  const { lang, words, t } = await getChatWords(sw.on.languages ? undefined : "en");
  // Row level security: this returns nothing unless the signed-in member is one of the two in the conversation.
  const { data: conv } = await supabase.from("conversations").select("*").eq("id", id).maybeSingle();
  if (!conv) notFound();
  const c = conv as Conversation & { business_id?: string | null; customer_id?: string | null };
  // A business chat (0071): the team answers it from the Team inbox; the customer sees the business's name.
  // With the Team inbox switched off (0073), the owner answers here, as before Phase 5; other staff wait for it to return.
  const isPair = c.member_a === user.id || c.member_b === user.id;
  if (c.customer_id && c.customer_id !== user.id && (sw.on.team || !isPair)) redirect(`/messages/team/${id}`);
  const other = otherMember(c, user.id);
  // Quote and order cards (0071) come only from the real records; the customer sees them the same way the staff do.
  const [{ data: biz }, { data: cardRows }] = c.business_id
    ? await Promise.all([
        supabase.from("businesses").select("name, slug").eq("id", c.business_id).maybeSingle(),
        supabase.from("chat_record_cards").select("*").eq("conversation_id", id).order("updated_at", { ascending: false }).limit(20),
      ])
    : [{ data: null }, { data: [] }];
  const business = biz as { name: string; slug: string } | null;
  const [{ data: rows }, cards, { data: iBlocked }, { data: blockedEither }, , investors] = await Promise.all([
    supabase.from("direct_messages").select(LIVE_COLS_V3).eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE + 1),
    memberCards(supabase, [other]),
    supabase.from("member_blocks").select("blocked_id").eq("blocker_id", user.id).eq("blocked_id", other).maybeSingle(),
    supabase.rpc("is_blocked_between", { a: user.id, b: other }),
    supabase.rpc("mark_conversation_read", { p_conversation: id }),
    investorProfiles(supabase, [other]),
  ]);
  const investor = investors.get(other);
  // Before 0068 the reply/file columns are missing, and before 0066 client_id too: read again with fewer columns, so the
  // screen still works (without the Phase 3 extras) whatever the database has.
  let got = (rows ?? null) as unknown as LiveMessage[] | null;
  const comforts = got !== null && sw.on.comforts;
  if (!got) {
    const { data: v2 } = await supabase.from("direct_messages").select(LIVE_COLS).eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE + 1);
    got = (v2 ?? null) as LiveMessage[] | null;
  }
  if (!got) {
    const { data: plain } = await supabase.from("direct_messages").select("id, sender_id, body, created_at, hidden_at").eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE + 1);
    got = ((plain ?? []) as Omit<LiveMessage, "client_id">[]).map((m) => ({ ...m, client_id: null }));
  }
  const hasOlder = got.length > PAGE;
  const msgs = got.slice(0, PAGE).reverse();
  // Business chat: the first name of whoever on the staff wrote each reply ("Ana"), so the customer knows who they
  // are talking to (owner's choice, 23 Dec 2026). Only first names; the header keeps the business's name.
  const staffIds = business ? [...new Set([other, ...msgs.map((m) => m.sender_id).filter((x) => x !== user.id)])] : [];
  const staffCards = staffIds.length ? await memberCards(supabase, staffIds) : new Map();
  const senderNames = Object.fromEntries(staffIds.map((x) => [x, firstName(staffCards.get(x)?.name)]).filter(([, v]) => v !== "Teammate"));
  const card = cards.get(other);
  const name = business?.name ?? card?.name ?? "FLAME PH member";
  // The other member's photo in the top bar (0064 member_photos; initials before that or with no photo).
  const photo = business ? null : (await memberPhotos(supabase, [other])).get(other) ?? null;
  const profileHref = business ? `/directory/${business.slug}` : card?.slug ? `/members/${card.slug}` : null;
  const blocked = Boolean(blockedEither);
  const seen = theirReadAt(c, user.id);
  const err = sp.error ? MSG_ERRORS[sp.error] ?? MSG_ERRORS.failed : null;
  const note = noteText(sp.note);
  const topic = isTopic(sp.topic) ? sp.topic : null;

  // Phase 3 (0068): reactions, my pin/mute/archive switches, and whether this is a message request.
  const [{ data: reacts }, { data: mine }, { data: friend }] = comforts ? await Promise.all([
    supabase.from("message_reactions").select("message_id, user_id, emoji").eq("conversation_id", id).limit(1000),
    supabase.from("conversation_settings").select("conversation_id, pinned_at, muted, archived_at, accepted_at").eq("conversation_id", id).eq("user_id", user.id).maybeSingle(),
    supabase.from("friendships").select("status").eq("status", "accepted")
      .or(`and(requester_id.eq.${user.id},addressee_id.eq.${other}),and(requester_id.eq.${other},addressee_id.eq.${user.id})`).maybeSingle(),
  ]) : [{ data: null }, { data: null }, { data: null }];
  const setting = (mine ?? undefined) as ChatSetting | undefined;
  const request = comforts && !blocked && isRequest(c, user.id, setting, Boolean(friend));

  const translate = Boolean(business) && translateConfigured() && sw.on.languages;

  // Phase 7 Step 5 (0075/0076): a voice call button for this one-to-one chat, only while the Voice calls switch is on
  // for this member. The database checks the rules again at every step of a call.
  const { data: callAnswer } = sw.on.voice_calls && !blocked
    ? await supabase.rpc("call_permission", { p_conversation: id, p_kind: "voice" })
    : { data: null };
  const showCall = showCallButton(callAnswer);
  // Step 15 (0080/0081): the camera icon too, only for paid members while the Video calls switch is on for them. The
  // database checks the paid rules, minutes and daily starts again when the call starts.
  const videoOn = showCall && sw.on.video_calls;
  // Step 6: this chat's calls, shown as lines between the messages (the member's own calls only: row level security).
  const { data: callRows } = sw.on.voice_calls
    ? await supabase.from("calls").select(CALL_LOG_COLS).eq("conversation_id", id).order("started_at", { ascending: false }).limit(50)
    : { data: null };

  // Opened from WeCare, often in a hurry: no business quick starts, one large way back, and a tapped Call rings by itself.
  const care = sp.from === "wecare";

  return (
    <ChatWordsProvider lang={lang} words={words}>
    <div className="mx-auto max-w-2xl space-y-3">
      {/* Look and feel (24 Dec 2026): one bar like other chat apps — Back, photo, name (tap for their page), then Call.
          It stays at the top while the chat scrolls. */}
      <header className="card sticky top-[var(--shell-top,3.5rem)] z-30 flex items-center gap-2 p-2 shadow-[0_-12px_0_0_var(--bg),0_2px_6px_rgba(0,0,0,0.08)]">
        <Link href="/messages" aria-label={t("chat.messages")} title={t("chat.messages")}
          className="grid size-12 shrink-0 place-items-center rounded-full text-2xl font-bold text-primary hover:bg-bg-soft"><span aria-hidden>←</span></Link>
        <Avatar name={name} src={photo} size={44} />
        {(() => {
          const who = (
            <>
              <h1 className="truncate text-lg font-bold leading-tight">{name}{profileHref && <span aria-hidden className="font-normal text-muted"> ›</span>}</h1>
              <p className="truncate text-sm text-muted">
                {business ? t("chat.business_chat_staff", { name: business.name }) : [card?.sector, card?.city].filter(Boolean).join(" · ") || "FLAME PH member"}
              </p>
            </>
          );
          return (
            <div className="min-w-0 flex-1">
              {profileHref
                ? <Link href={profileHref} title={business ? t("chat.see_business") : t("chat.see_their_page")} className="block min-h-12 rounded-xl py-0.5 hover:bg-bg-soft">
                    {who}<span className="sr-only">{business ? t("chat.see_business") : t("chat.see_their_page")}</span>
                  </Link>
                : <div className="py-0.5">{who}</div>}
              {investor && <InvestorBadge label={investor} />}
            </div>
          );
        })()}
        {/* Step 11: the call box itself lives in the site frame (CallDock), so moving to another page keeps the call. */}
        {showCall && <CallSlotButton conversationId={id} me={user.id} otherName={name} permission={String(callAnswer)} relayOn={sw.on.call_relay} helpOn={sw.on.call_browser_help} videoOn={videoOn} />}
      </header>
      {investor && <InvestorWarning compact />}

      {note && <div role="status"><Notice tone="ok">{note}</Notice></div>}
      {/* Step 10: opened from a partner site's "Message" or "Call" link. A Call link never starts the call by itself. */}
      {/* The Calls page's 📞 button lands here too (25 Dec 2026), with or without the Quick inbox switch. */}
      {care && <a href="https://wecare.flameph.org" className="btn btn-outline min-h-12 w-full font-bold"><span aria-hidden>←</span> Back to WeCare</a>}
      {care && sp.call === "ready" && callAnswer === "ok" && <CareCallStart conversationId={id} />}
      {((!care && sw.on.quick_inbox && isLinkSource(sp.from)) || ((care || sp.from === "list") && sp.call === "ready" && showCall)) && (
        <div role="status" data-from-site={sp.from} data-call-ready={sp.call === "ready" && showCall ? "" : undefined}>
          <Notice tone="ok">
            {!care && isLinkSource(sp.from) ? `Opened from ${LINK_SITE_NAMES[sp.from]}. ` : ""}
            {sp.call === "ready" && showCall ? `Tap 📞 Call at the top when you're ready to call ${name}.` : "Your chat there stays as it is."}
          </Notice>
        </div>
      )}

      {request && (
        <section aria-labelledby="req-h" className="card space-y-2 border-flame/40 p-3">
          <h2 id="req-h" className="font-bold">{t("chat.request_title", { name })}</h2>
          <p className="text-sm text-muted">{t("chat.request_body")}</p>
          <form action={setConversationSetting} className="flex gap-2">
            <input type="hidden" name="id" value={id} /><input type="hidden" name="what" value="accept" /><input type="hidden" name="back" value={here} />
            <button className="btn btn-primary min-h-11 flex-1">{t("chat.accept")}</button>
            <a href="#safety-h" className="btn btn-outline min-h-11 flex-1">{t("chat.block_or_report")}</a>
          </form>
        </section>
      )}

      {/* Quick starts (owner, 14 Dec 2026): fill the box for an inquiry or an order; the member edits it before sending. */}
      {!blocked && !care && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" aria-label={t("chat.quick_start")}>
          {(Object.keys(TOPICS) as MessageTopic[]).map((k) => (
            <Link key={k} href={`${here}?topic=${k}#write`} replace scroll={false} aria-current={topic === k ? "true" : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border px-3 text-sm font-semibold ${topic === k ? "border-primary bg-primary-soft text-primary" : "border-line hover:border-primary"}`}>
              <span aria-hidden>{TOPICS[k].icon}</span>{t(`chat.topic_${k}`)}
            </Link>
          ))}
        </div>
      )}

      {business && <RecordCards cards={(cardRows ?? []) as RecordCard[]} />}

      <ChatRoom key={topic ?? "chat"} conversationId={id} me={user.id} otherName={name} initial={msgs} hasOlder={hasOlder}
        calls={sw.on.voice_calls ? ((callRows ?? []) as unknown as CallLog[]) : undefined}
        callButton={showCall ? <CallNearSend conversationId={id} otherName={name} label={t("chat.call")} /> : undefined}
        theirReadAt={seen} myReadAtBefore={myReadAt(c, user.id)} canSend={!blocked}
        startText={topic ? topicText(topic, name) : undefined} orderNote={topic === "order" ? NO_MONEY : undefined}
        serverError={err} backPath={here} comforts={comforts} initialReactions={(reacts ?? []) as Reaction[]}
        emptyText={business ? t("chat.biz_empty", { name: business.name }) : undefined} translate={translate}
        senderNames={business ? senderNames : undefined} live={sw.on.live} measure={sw.on.metrics} />

      {sw.on.languages && <ChatLangPicker translate={translate} />}

      {comforts && (
        <nav aria-label={t("chat.chat_options")} className="flex flex-wrap gap-2">
          {([
            setting?.pinned_at ? ["unpin", t("chat.unpin")] : ["pin", t("chat.pin")],
            setting?.muted ? ["unmute", t("chat.unmute")] : ["mute", t("chat.mute")],
            setting?.archived_at ? ["unarchive", t("chat.unarchive")] : ["archive", t("chat.archive")],
          ] as const).map(([what, label]) => (
            <form key={what} action={setConversationSetting}>
              <input type="hidden" name="id" value={id} /><input type="hidden" name="what" value={what} />
              <input type="hidden" name="back" value={what === "archive" ? "/messages" : here} />
              <button className="inline-flex min-h-11 items-center rounded-full border border-line px-3 text-sm font-semibold hover:border-primary">{label}</button>
            </form>
          ))}
        </nav>
      )}

      {blocked && (
        <Notice tone="info">{iBlocked ? t("chat.you_blocked", { name }) : t("chat.cant_reply")}</Notice>
      )}

      <section aria-labelledby="safety-h" className="card p-3">
        <h2 id="safety-h" className="font-bold">{t("chat.safety")}</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <Link href={reportHref("member", other, here)} className={`${btn} btn-outline`}>{t("chat.report_name", { name })}</Link>
          {iBlocked ? (
            <form action={setBlock}>
              <input type="hidden" name="member_id" value={other} /><input type="hidden" name="back" value={here} /><input type="hidden" name="on" value="0" />
              <button className={`${btn} btn-outline`} aria-label={t("chat.unblock", { name })}>{t("chat.unblock", { name })}</button>
            </form>
          ) : (
            <details>
              <summary className={`${btn} btn-outline cursor-pointer list-none`}>{t("chat.block", { name })}</summary>
              <form action={setBlock} className="mt-2 grid gap-2">
                <input type="hidden" name="member_id" value={other} /><input type="hidden" name="back" value={here} /><input type="hidden" name="on" value="1" />
                <p className="text-sm text-muted">{t("chat.block_explain_member")}</p>
                <button className={`${btn} btn-primary`} aria-label={`${t("chat.block_yes")}: ${name}`}>{t("chat.block_yes")}</button>
              </form>
            </details>
          )}
        </div>
        <p className="mt-2 text-xs text-muted">{t("chat.report_one_note")}</p>
      </section>
    </div>
    </ChatWordsProvider>
  );
}
