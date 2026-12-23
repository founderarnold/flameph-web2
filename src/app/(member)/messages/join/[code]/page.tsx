import Link from "next/link";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { ChatPaused } from "@/components/messages/ChatPilot";
import { requireUser } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { joinByInvite } from "@/app/account/group-chat-actions";
import { GROUP_ERRORS, isInviteCode } from "@/lib/group-chats";

export const metadata = { title: "Join a group", robots: { index: false } };

/** An invite link (0070): see the group's name and size, then join or ask to join. Nothing happens without a tap. */
export default async function JoinGroupPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { code } = await params;
  const sp = await searchParams;
  const { supabase, user } = await requireUser(`/messages/join/${encodeURIComponent(code)}`);
  // Chat launch switch (0073): this part of chat can be paused without a redeploy.
  if (!(await myChatSwitches(supabase, user.id)).on.groups) return <ChatPaused what="groups" />;
  const { data } = isInviteCode(code) ? await supabase.rpc("group_by_invite", { p_code: code }).maybeSingle() : { data: null };
  const g = data as { id: string; name: string; about: string | null; privacy: string; members: number; my_status: string | null } | null;
  const err = sp.error ? GROUP_ERRORS[sp.error] ?? GROUP_ERRORS.failed : null;
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <Link href="/messages?v=groups" className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Groups</Link>
      {!g ? (
        <Notice tone="info">{GROUP_ERRORS.invite_off}</Notice>
      ) : (
        <section className="card space-y-3 p-4">
          <h1 className="text-2xl font-bold">{g.name}</h1>
          <p className="text-sm text-muted">{g.privacy === "private" ? "Private group" : "Group"} · {g.members} {g.members === 1 ? "member" : "members"}</p>
          {g.about && <p>{g.about}</p>}
          {err && <div role="alert"><Notice tone="danger">{err}</Notice></div>}
          {g.my_status === "active" ? (
            <Link href={`/messages/g/${g.id}`} className="btn btn-primary min-h-12 w-full">You&apos;re in. Open the group</Link>
          ) : g.my_status === "pending" || sp.note === "asked" ? (
            <div role="status"><Notice tone="ok">You asked to join. An admin will let you in; you&apos;ll find the group in Messages then.</Notice></div>
          ) : (
            <form action={joinByInvite} className="space-y-2">
              <input type="hidden" name="code" value={code} />
              <p className="text-sm text-muted">Members see your name and what you write in the group. You can leave any time.</p>
              <SubmitButton className="btn btn-primary min-h-12 w-full" pendingText="Joining…">{g.privacy === "private" ? "Ask to join" : "Join the group"}</SubmitButton>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
