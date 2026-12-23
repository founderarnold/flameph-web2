import Link from "next/link";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { ChatPaused } from "@/components/messages/ChatPilot";
import { requireUser } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { createGroupChat } from "@/app/account/group-chat-actions";
import { GROUP_ABOUT_MAX, GROUP_ERRORS, GROUP_MAX, GROUP_NAME_MAX } from "@/lib/group-chats";

export const metadata = { title: "New group chat", robots: { index: false } };

/** Make a group chat (0070): a name, open or private, and an optional line about it. */
export default async function NewGroupPage({ searchParams }: { searchParams: Promise<{ error?: string; name?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireUser("/messages/new-group");
  // Chat launch switch (0073): this part of chat can be paused without a redeploy.
  if (!(await myChatSwitches(supabase, user.id)).on.groups) return <ChatPaused what="groups" />;
  const err = sp.error ? GROUP_ERRORS[sp.error] ?? GROUP_ERRORS.failed : null;
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <Link href="/messages?v=groups" className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Groups</Link>
      <h1 className="text-2xl font-bold">New group chat</h1>
      <p className="text-sm text-muted">Up to {GROUP_MAX} people. You are the owner: you can make admins, share an invite link, and turn it off any time.</p>
      {err && <div role="alert"><Notice tone="danger">{err}</Notice></div>}
      <form action={createGroupChat} className="card space-y-4 p-4">
        <div>
          <label htmlFor="g-name" className="block font-semibold">Group name</label>
          <input id="g-name" name="name" required minLength={2} maxLength={GROUP_NAME_MAX} defaultValue={sp.name ?? ""} autoComplete="off"
            placeholder="e.g. Batangas coffee sellers" className="input mt-1 min-h-12 w-full text-[16px]" />
        </div>
        <div>
          <label htmlFor="g-about" className="block font-semibold">What is it for? <span className="font-normal text-muted">(optional)</span></label>
          <textarea id="g-about" name="about" rows={2} maxLength={GROUP_ABOUT_MAX} className="input mt-1 min-h-12 w-full text-[16px]" />
        </div>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Who can join with the invite link?</legend>
          <label className="flex min-h-12 items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-primary">
            <input type="radio" name="private" value="0" defaultChecked className="mt-1 size-5" />
            <span><span className="block font-semibold">Anyone with the link</span><span className="block text-sm text-muted">They join at once.</span></span>
          </label>
          <label className="flex min-h-12 items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-primary">
            <input type="radio" name="private" value="1" className="mt-1 size-5" />
            <span><span className="block font-semibold">Private: admins approve</span><span className="block text-sm text-muted">People with the link ask to join; an admin lets them in. Outsiders can&apos;t see the group.</span></span>
          </label>
        </fieldset>
        <SubmitButton className="btn btn-primary min-h-12 w-full" pendingText="Making the group…">Make the group</SubmitButton>
      </form>
    </div>
  );
}
