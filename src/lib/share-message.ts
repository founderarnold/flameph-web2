// What travels with a shared FLAME PH post link (owner request 21 Dec 2026): the person who gets it in Messenger, Viber,
// SMS or email should see at once that it comes from FLAME PH, what kind of post it is and who posted it, so the link
// does not look like spam or phishing. Plain rules only (no server imports), so the tests and the browser can use them.
import { POST_KINDS, isPostKind, type PostKind } from "@/lib/feed-rules";
import { INVESTOR_REMINDER_PATH, INVESTOR_SHORT_EN } from "@/lib/legal-text";

export const SITE_HOST = "www.flameph.org";
const EXCERPT_MAX = 80;

/** The post's kind for a shared link (?k=), or "update" when missing or unknown. */
export const sharedKind = (k: unknown): PostKind => (isPostKind(k) ? k : "update");

/** The path of a shared post: the kind goes in the link so the link preview can say what it is without reading the post. */
export const sharePath = (id: string, kind: PostKind) => `/posts/${id}?k=${kind}`;

/** First words of the post, one line, no links. Never for an investor or funder post. */
function excerpt(body: string): string {
  const flat = body.replace(/https?:\/\/\S+/gi, "").replace(/\s+/g, " ").trim();
  if (flat.length <= EXCERPT_MAX) return flat;
  const cut = flat.slice(0, EXCERPT_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 40 ? cut.slice(0, space) : cut).replace(/[\s,.;:-]+$/, "")}…`;
}

/** Title and text for the phone's share sheet and the copied link. The link itself is added after the text. */
export function postShareMessage({ kind, investor, author, body }: { kind: PostKind; investor: boolean; author: string; body: string }) {
  const type = investor ? POST_KINDS.investor : POST_KINDS[kind];
  const lines = [
    `📩 A post shared from FLAME PH (${SITE_HOST}), the free community for Filipino MSMEs.`,
    `Type: ${type.label} (${type.help.toLowerCase()})`,
    `Posted by: ${author}`,
  ];
  const said = investor ? "" : excerpt(body);
  if (said) lines.push(`“${said}”`);
  if (investor) lines.push(`⚠️ ${INVESTOR_SHORT_EN}`, `Full reminder: https://${SITE_HOST}${INVESTOR_REMINDER_PATH}`);
  lines.push(`The link opens ${SITE_HOST}. FLAME PH members log in to read the post.`);
  return { title: `FLAME PH post: ${type.label} by ${author}`, text: lines.join("\n") };
}

/** The link preview (Messenger, Viber, Facebook…) of a shared post: built from the kind in the link only, never from the post. */
export function sharedPostPreview(kind: PostKind) {
  const type = POST_KINDS[kind];
  const description = kind === "investor"
    ? `A FLAME PH member shared an investor or funder post with you. ${INVESTOR_SHORT_EN.replace(/^Investor or funder post\. /, "")} Members log in on ${SITE_HOST} to read it.`
    : `A FLAME PH member shared a post with you: ${type.help.toLowerCase()}. Members log in on ${SITE_HOST} to read it. FLAME PH is the free community for Filipino MSMEs.`;
  return { title: `Shared FLAME PH post: ${type.label}`, description };
}
