import Link from "next/link";
import { investorProfiles } from "@/lib/feed-data";
import { InvestorBadge } from "@/components/feed/PostCard";
import { InvestorWarning } from "@/components/feed/InvestorWarning";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { Avatar, Notice } from "@/components/ui";
import { ChatRoom } from "@/components/messages/ChatRoom";
import type { LiveMessage } from "@/app/account/message-actions";
import { setBlock } from "@/app/account/people-actions";
import { memberCards } from "@/lib/people";
import { noteText } from "@/lib/people-rules";
import { MSG_ERRORS, TOPICS, isTopic, myReadAt, otherMember, theirReadAt, topicText, type Conversation, type MessageTopic } from "@/lib/messages";
import { NO_MONEY_EN as NO_MONEY } from "@/lib/legal-text";
import { reportHref } from "@/components/feed/PostCard";

export const metadata = { title: "Conversation", robots: { index: false } };

const PAGE = 50;
const btn = "btn min-h-11 w-full px-3 text-sm";

/** One conversation: the messages, a reply box, and Block and Report for the other member, right here. */
export default async function ConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; note?: string; topic?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const here = `/messages/${id}`;
  const { supabase, user } = await requireUser(here);
  // Row level security: this returns nothing unless the signed-in member is one of the two in the conversation.
  const { data: conv } = await supabase.from("conversations").select("*").eq("id", id).maybeSingle();
  if (!conv) notFound();
  const c = conv as Conversation;
  const other = otherMember(c, user.id);
  const [{ data: rows }, cards, { data: iBlocked }, { data: blockedEither }, , investors] = await Promise.all([
    supabase.from("direct_messages").select("id, sender_id, body, created_at, hidden_at, client_id").eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE + 1),
    memberCards(supabase, [other]),
    supabase.from("member_blocks").select("blocked_id").eq("blocker_id", user.id).eq("blocked_id", other).maybeSingle(),
    supabase.rpc("is_blocked_between", { a: user.id, b: other }),
    supabase.rpc("mark_conversation_read", { p_conversation: id }),
    investorProfiles(supabase, [other]),
  ]);
  const investor = investors.get(other);
  // Before 0066 the client_id column is missing: read again without it, so the screen still works.
  let got = (rows ?? null) as LiveMessage[] | null;
  if (!got) {
    const { data: plain } = await supabase.from("direct_messages").select("id, sender_id, body, created_at, hidden_at").eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE + 1);
    got = ((plain ?? []) as Omit<LiveMessage, "client_id">[]).map((m) => ({ ...m, client_id: null }));
  }
  const hasOlder = got.length > PAGE;
  const msgs = got.slice(0, PAGE).reverse();
  const card = cards.get(other);
  const name = card?.name ?? "FLAME PH member";
  const blocked = Boolean(blockedEither);
  const seen = theirReadAt(c, user.id);
  const err = sp.error ? MSG_ERRORS[sp.error] ?? MSG_ERRORS.failed : null;
  const note = noteText(sp.note);
  const topic = isTopic(sp.topic) ? sp.topic : null;

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <Link href="/messages" className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Messages</Link>
      <header className="card flex items-center gap-3 p-3">
        <Avatar name={name} size={44} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold">{name}</h1>
          {card?.slug ? <Link href={`/members/${card.slug}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">See their page</Link>
            : <p className="text-sm text-muted">{[card?.sector, card?.city].filter(Boolean).join(" · ") || "FLAME PH member"}</p>}
          {investor && <InvestorBadge label={investor} />}
        </div>
      </header>
      {investor && <InvestorWarning compact />}

      {note && <div role="status"><Notice tone="ok">{note}</Notice></div>}

      {/* Quick starts (owner, 14 Dec 2026): fill the box for an inquiry or an order; the member edits it before sending. */}
      {!blocked && (
        <div className="flex flex-wrap gap-2" aria-label="Quick start">
          {(Object.keys(TOPICS) as MessageTopic[]).map((k) => (
            <Link key={k} href={`${here}?topic=${k}#write`} replace scroll={false} aria-current={topic === k ? "true" : undefined}
              className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-3 text-sm font-semibold ${topic === k ? "border-primary bg-primary-soft text-primary" : "border-line hover:border-primary"}`}>
              <span aria-hidden>{TOPICS[k].icon}</span>{TOPICS[k].label}
            </Link>
          ))}
        </div>
      )}

      <ChatRoom key={topic ?? "chat"} conversationId={id} me={user.id} otherName={name} initial={msgs} hasOlder={hasOlder}
        theirReadAt={seen} myReadAtBefore={myReadAt(c, user.id)} canSend={!blocked}
        startText={topic ? topicText(topic, name) : undefined} orderNote={topic === "order" ? NO_MONEY : undefined}
        serverError={err} backPath={here} />

      {blocked && (
        <Notice tone="info">{iBlocked ? `You blocked ${name}. Neither of you can send messages here.` : "You can't reply in this conversation."}</Notice>
      )}

      <section aria-labelledby="safety-h" className="card p-3">
        <h2 id="safety-h" className="font-bold">Safety</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <Link href={reportHref("member", other, here)} className={`${btn} btn-outline`}>Report {name}</Link>
          {iBlocked ? (
            <form action={setBlock}>
              <input type="hidden" name="member_id" value={other} /><input type="hidden" name="back" value={here} /><input type="hidden" name="on" value="0" />
              <button className={`${btn} btn-outline`} aria-label={`Unblock ${name}`}>Unblock {name}</button>
            </form>
          ) : (
            <details>
              <summary className={`${btn} btn-outline cursor-pointer list-none`}>Block {name}</summary>
              <form action={setBlock} className="mt-2 grid gap-2">
                <input type="hidden" name="member_id" value={other} /><input type="hidden" name="back" value={here} /><input type="hidden" name="on" value="1" />
                <p className="text-sm text-muted">Blocking stops messages both ways, ends any friendship and follow, and hides your posts from each other. They aren&apos;t told.</p>
                <button className={`${btn} btn-primary`} aria-label={`Yes, block ${name}`}>Yes, block</button>
              </form>
            </details>
          )}
        </div>
        <p className="mt-2 text-xs text-muted">To report one message, tap Report under it. Moderators see only the message you report, never the rest of this conversation.</p>
      </section>
    </div>
  );
}
