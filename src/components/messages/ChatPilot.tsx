import Link from "next/link";
import { Notice } from "@/components/ui";
import { COMPLAINT_REASONS } from "@/lib/chat-switches";
import { reportChatProblem } from "@/app/account/chat-pilot-actions";

// Chat launch pieces (0073): the "paused" screen for a switched-off part of chat, the pilot notice, and the
// "Something wrong with chat?" form. Plain server components: they work before any script loads.

const PAUSED = {
  groups: { title: "Group chats are paused for a short while", text: "Your groups and their messages are safe. One-to-one chats still work." },
  team: { title: "The Team inbox is paused for a short while", text: "Business owners can answer their customers from Messages. Notes and quick replies come back when the Team inbox does." },
} as const;

export function ChatPaused({ what }: { what: keyof typeof PAUSED }) {
  const p = PAUSED[what];
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <Link href="/messages" className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Messages</Link>
      <section className="card space-y-2 p-4" aria-labelledby="paused-h">
        <h1 id="paused-h" className="text-xl font-bold">{p.title}</h1>
        <p className="text-muted">{p.text}</p>
        <Link href="/messages" className="btn btn-primary min-h-12 w-full sm:w-auto">Back to Messages</Link>
      </section>
    </div>
  );
}

/** Shown on Messages to members in the pilot while measuring is on, so nothing is measured without them knowing. */
export function PilotNotice() {
  return (
    <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm text-primary">
      <strong>You&apos;re in the FLAME PH Chat pilot.</strong> For two weeks this phone notes how fast your messages arrive and if any
      fail. Only numbers: never what you write or who you write to. <a href="#chat-problem" className="font-semibold underline">Tell us if something is wrong</a>.
    </p>
  );
}

const SENT_NOTE: Record<string, { tone: "ok" | "danger"; text: string }> = {
  sent: { tone: "ok", text: "Thank you. The FLAME PH team will look at it." },
  many: { tone: "danger", text: "You've sent 5 today. Please message FLAME PH support for anything urgent." },
  failed: { tone: "danger", text: "That didn't send. Please try again." },
  pick: { tone: "danger", text: "Please pick what went wrong." },
};

export function ChatProblemForm({ result }: { result?: string }) {
  const note = result ? SENT_NOTE[result] : undefined;
  return (
    <details id="chat-problem" className="card p-3" open={Boolean(note)}>
      <summary className="flex min-h-12 cursor-pointer items-center font-semibold text-primary">Something wrong with chat?</summary>
      {note && <div role="status" className="mt-2"><Notice tone={note.tone}>{note.text}</Notice></div>}
      <form action={reportChatProblem} className="mt-2 space-y-3">
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm font-semibold">What happened?</legend>
          {Object.entries(COMPLAINT_REASONS).map(([k, label]) => (
            <label key={k} className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-3">
              <input type="radio" name="reason" value={k} required className="size-5" /> <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <label className="block text-sm font-semibold" htmlFor="chat-problem-note">Anything to add? (optional)</label>
        <textarea id="chat-problem-note" name="note" maxLength={300} rows={2} className="input w-full text-[16px]"
          placeholder="For example: a message from Ana came 5 minutes late. Please don't write passwords or codes." />
        <button className="btn btn-primary min-h-12 w-full">Send to FLAME PH</button>
      </form>
    </details>
  );
}
