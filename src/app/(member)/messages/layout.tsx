import { headers } from "next/headers";
import { CHAT_APP_HEADER, chatAppBase } from "@/lib/chat-app";
import { getSession } from "@/lib/auth";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { CrossSiteLink } from "@/components/chat-app/CrossSiteLink";

/**
 * Phase 7 Step 11: on flameph.org, every Messages page gets "Open FLAME PH CHAT", which opens the same chat full size
 * on chat.flameph.org. Shown only when the "Full chat app" switch is on for this member and the chat address is set
 * (NEXT_PUBLIC_CHAT_APP_URL). On chat.flameph.org itself the top bar has "flameph.org" instead.
 */
export default async function MessagesLayout({ children }: { children: React.ReactNode }) {
  const head = await headers();
  const base = chatAppBase();
  let show = false;
  if (base && head.get(CHAT_APP_HEADER) !== "1") {
    const { supabase, user } = await getSession();
    if (user) show = (await myChatSwitches(supabase, user.id)).on.full_chat_app;
  }
  return (
    <>
      {show && base && (
        <div className="mb-2 flex justify-end" data-open-chat-row>
          <CrossSiteLink to="chat" base={base} className="bg-primary text-white" />
        </div>
      )}
      {children}
    </>
  );
}
