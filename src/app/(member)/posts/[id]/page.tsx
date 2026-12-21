import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import { decodeCursor, encodeCursor } from "@/lib/feed-rules";
import { COMMENT_COLUMNS, getPost, groupTags, investorLabels, missing0026, postExtras, statsOf, type FeedComment } from "@/lib/feed-data";
import { relationship } from "@/lib/people";
import { noteText } from "@/lib/people-rules";
import { RelationshipActions } from "@/components/people/RelationshipActions";
import { CommentItem, PostCard } from "@/components/feed/PostCard";
import { CommentForm } from "@/components/feed/CommentForm";
import { InvestorWarning } from "@/components/feed/InvestorWarning";
import { FeedFocus } from "@/components/shell/FeedFocus";
import { Notice } from "@/components/ui";
import { DONE_TEXT, type FeedDone } from "@/lib/member-shell";
import { setPostShareSites } from "@/app/account/feed-actions";
import { SHARE_SITES, SHARE_SITE_KEYS, cleanShareSites } from "@/lib/shared-stories";
import { sharedKind, sharedPostPreview } from "@/lib/share-message";
import { SharedPostWelcome } from "@/components/feed/SharedPostWelcome";
import { loadSharedPeek } from "@/lib/share-link-server";

// Shared links: never indexed. The link preview in Messenger, Viber, WhatsApp or Facebook says it is a FLAME PH post and what
// kind (from ?k= in the link). Only when the post's author shared it (signed s= in the link, share-link-server.ts) and the
// post is for all members and not an investor or funder post does the preview show its first words, the author and a photo.
export async function generateMetadata({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string; s?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const kind = sharedKind(sp.k);
  const peek = await loadSharedPeek(id, sp.s);
  const { title, description } = peek ?? sharedPostPreview(kind);
  const card = `/api/share-card?${new URLSearchParams({ id, k: peek?.kind ?? kind, ...(peek && sp.s ? { s: sp.s } : {}) })}`;
  const images = [{ url: card, width: 1200, height: 630, alt: title }];
  return {
    title, description, robots: { index: false },
    openGraph: { title, description, siteName: "FLAME PH", type: "article" as const, images },
    twitter: { card: "summary_large_image" as const, title, description, images: [card] },
  };
}
const COMMENTS_PAGE = 30;

/** One member post with all its comments (members only). Shared links open here. */
export default async function PostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ before?: string; delete?: string; focus?: string; done?: string; note?: string; k?: string; s?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  // Signed out (someone who got the link in a chat): a page that says what this is and asks them to log in. Nothing of the post
  // shows, except a short peek (first words, author, photo) when the author shared the link themselves.
  const session = await getSession();
  if (!session.user || !session.supabase) return <SharedPostWelcome next={`/posts/${id}`} kind={sharedKind(sp.k)} peek={await loadSharedPeek(id, sp.s)} />;
  const { supabase, user } = session;
  const post = await getPost(supabase, id);
  if (!post) notFound();

  // Comments, newest first, COMMENTS_PAGE at a time.
  const cursor = decodeCursor(sp.before);
  const build = (cols: string) => {
    let req = supabase.from("feed_comments").select(cols).eq("post_id", id).eq("status", "published")
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(COMMENTS_PAGE + 1);
    if (cursor) req = req.or(`created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`);
    return req;
  };
  const loadComments = async () => {
    const first = await build(`${COMMENT_COLUMNS}, author_investor`);
    return missing0026(first.error) ? build(COMMENT_COLUMNS) : first;
  };
  const mine = post.author_id === user.id;
  const [{ data: rows }, extras, groups, rel] = await Promise.all([loadComments(), postExtras(supabase, [id], 0), groupTags(supabase, [post]), mine ? null : relationship(supabase, user.id, post.author_id)]);
  const note = noteText(sp.note);
  const all = (rows ?? []) as unknown as FeedComment[];
  const comments = all.slice(0, COMMENTS_PAGE);
  const last = comments[comments.length - 1];
  const older = all.length > COMMENTS_PAGE && last ? `/posts/${id}?before=${encodeURIComponent(encodeCursor(last.created_at, last.id))}#comments` : null;
  const back = `/posts/${id}`;
  const done = sp.done && sp.done in DONE_TEXT ? (sp.done as FeedDone) : null;
  const investor = post.kind === "investor" || Boolean(post.author_investor);
  const labels = await investorLabels(supabase, [post, ...comments]);
  // Shared stories (0060): the author sees where the post also shows and can change it. Before 0060: nothing shown.
  const canShare = mine && post.status === "published" && (post.audience ?? "members") === "members" && !post.group_id;
  const shared = canShare
    ? await supabase.from("feed_posts").select("share_sites").eq("id", id).maybeSingle().then((r) => (r.error ? null : cleanShareSites((r.data?.share_sites as string[] | null) ?? [])))
    : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <FeedFocus focus={sp.focus} latest={null} />
      <h1 className="sr-only">Post by {post.author_name ?? "a FLAME PH member"}</h1>
      <Link href={`/home?focus=post-${id}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Back to feed</Link>
      {done && <div role="status"><Notice tone="ok">{DONE_TEXT[done]}</Notice></div>}
      {note && <div role="status"><Notice tone="ok">{note}</Notice></div>}
      <PostCard post={post} stats={statsOf(extras.stats, id)} comments={[]} viewerId={user.id} back={back} detail confirmDelete={sp.delete === "1"} group={post.group_id ? groups.get(post.group_id) : null} labels={labels} />
      {shared && (
        <section aria-labelledby="share-h" data-post="share-sites" className="card p-4">
          <h2 id="share-h" className="font-bold">Also show on other FLAME PH sites</h2>
          <p className="mt-1 text-sm text-muted">{shared.length ? `Your photo or video shows in the Stories row of ${shared.map((k) => SHARE_SITES[k].label).join(", ")} for 3 days after you posted. Anyone visiting those sites can see it.` : "Only on flameph.org now. Tick a site to show your photo or video in its Stories row for 3 days after you posted. Anyone visiting that site can see it."}</p>
          <form action={setPostShareSites} className="mt-2 space-y-2">
            <input type="hidden" name="post_id" value={id} />
            <div className="grid gap-2 sm:grid-cols-3">
              {SHARE_SITE_KEYS.map((k) => (
                <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm font-semibold">
                  <input type="checkbox" name="share_sites" value={k} defaultChecked={shared.includes(k)} className="size-5" />{SHARE_SITES[k].label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary min-h-11">Save</button>
              {shared.length > 0 && <button formAction={setPostShareSites} name="stop" value="1" className="btn btn-outline min-h-11" formNoValidate>Stop showing on other sites</button>}
            </div>
          </form>
        </section>
      )}
      {rel && (
        <section aria-labelledby="author-h" className="card p-4">
          <h2 id="author-h" className="mb-2 text-sm font-bold">Connect with {post.author_name ?? "this member"}</h2>
          <RelationshipActions memberId={post.author_id} name={post.author_name ?? "this member"} rel={rel} back={back} />
        </section>
      )}
      {post.status === "published" && (
        <section id="comments" aria-labelledby="comments-h" className="card scroll-mt-24 p-4">
          <h2 id="comments-h" className="font-bold">Comments ({statsOf(extras.stats, id).comments})</h2>
          {investor && <div className="mt-2"><InvestorWarning compact /></div>}
          <CommentForm postId={id} back={back} />
          {comments.length === 0 ? <p className="mt-3 text-sm text-muted">No comments yet. Be the first.</p> : (
            <ul className="mt-3 space-y-2">
              {comments.map((c) => <CommentItem key={c.id} c={c} viewerId={user.id} postAuthorId={post.author_id} back={back} investor={investor} labels={labels} />)}
            </ul>
          )}
          {older && <Link href={older} className="btn btn-outline mt-3 min-h-11 w-full">Older comments</Link>}
          {investor && comments.length > 2 && <div className="mt-3"><InvestorWarning compact /></div>}
        </section>
      )}
    </div>
  );
}
