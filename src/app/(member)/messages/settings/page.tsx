import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { getChatWords } from "@/lib/chat-words-server";
import { ChatLangPicker, ChatWordsProvider } from "@/components/messages/ChatLanguage";
import { ChatSoundToggle } from "@/components/messages/ChatSounds";
import { PushToggle } from "@/components/PushToggle";
import { ChatInstallOffer } from "@/components/chat-app/ChatInstallOffer";

export const metadata = { title: "Chat settings" };

/**
 * Chat settings (Phase 7 Step 11), on flameph.org/messages/settings and chat.flameph.org/settings. Only settings that
 * already exist, gathered in one place: chat sounds, chat language, phone alerts, call history, and log out (which logs
 * out of both addresses, since they share one sign-in).
 */
export default async function ChatSettingsPage() {
  const { supabase, user } = await requireUser("/messages/settings");
  const sw = await myChatSwitches(supabase, user.id);
  const { lang, words } = await getChatWords(sw.on.languages ? undefined : "en");
  const row = "card flex min-h-14 items-center justify-between gap-3 px-4 py-2";
  return (
    <ChatWordsProvider lang={lang} words={words}>
      <div className="mx-auto max-w-xl space-y-3" data-chat-settings>
        <h1 className="font-heading text-2xl font-extrabold">Chat settings</h1>
        <div className={row}><span className="font-semibold">Message sounds</span><ChatSoundToggle /></div>
        {sw.on.languages && <ChatLangPicker />}
        {sw.on.voice_calls && <div data-call-alerts><PushToggle userId={user.id} compact forCalls /></div>}
        <div className="card p-4" data-install-settings><ChatInstallOffer always /></div>
        <Link href="/account/settings#notify-h" className={row}>
          <span className="font-semibold">Which alerts and emails you get</span><span aria-hidden className="text-muted">›</span>
        </Link>
        {sw.on.voice_calls && (
          <Link href="/messages/calls" className={row}>
            <span className="font-semibold"><span aria-hidden>📞</span> Call history</span><span aria-hidden className="text-muted">›</span>
          </Link>
        )}
        <p className="text-sm text-muted">flameph.org/messages and FLAME PH CHAT are the same chats with the same sign-in. A change here shows on both.</p>
        <form action="/auth/logout" method="post">
          <button className="min-h-12 w-full rounded-full border border-danger px-4 font-semibold text-danger" data-chat-logout>Log out (here and on FLAME PH CHAT)</button>
        </form>
      </div>
    </ChatWordsProvider>
  );
}
