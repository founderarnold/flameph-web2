// Full-screen stories like Facebook's (owner, 22 Dec 2026): a tap opens the story full screen (not the post), members
// can have several stories, stories can have a background sound (0068), and the same viewer runs on all 4 sites.
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const toUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
const load = async (p, deps = {}) => {
  let src = (await read(p)).replace(/^import "server-only";$/m, "");
  for (const [spec, url] of Object.entries(deps)) src = src.replaceAll(`"${spec}"`, `"${url}"`);
  const url = toUrl(ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return { mod: await import(url), url };
};
const media = await load("src/lib/post-media.ts");
const shared = await load("src/lib/shared-stories.ts");
const sounds = await load("src/lib/story-sounds.ts");
const { mod: S } = await load("src/lib/stories.ts", { "@/lib/post-media": media.url, "@/lib/shared-stories": shared.url, "@/lib/story-sounds": sounds.url });

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", ME = "33333333-3333-4333-8333-333333333333";
const row = (id, author, files, extra = {}) => ({
  id, author_id: author, author_name: author === A ? "Mitch" : author === B ? "Yang" : "Me", body: "Aircon cleaning, 26 na lang!",
  media: files.map((f, n) => ({ type: f, path: `${author}/post-x${id}-${n}.${f === "image" ? "jpg" : "mp4"}` })), video_url: null,
  created_at: `2026-12-22T1${id}:00:00Z`, ...extra,
});

test("every photo of a post is a story, else its video; posts without either make none", () => {
  assert.equal(S.postStories(row("1", A, ["image", "image", "image"]), "https://x.supabase.co").length, 3);
  const v = S.postStories(row("2", A, ["video"]), "https://x.supabase.co");
  assert.equal(v.length, 1);
  assert.ok(v[0].video && !v[0].picture);
  assert.equal(S.postStories(row("3", A, []), "https://x").length, 0);
  const yt = S.postStories({ ...row("4", A, []), video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }, "https://x");
  assert.match(yt[0].picture, /i\.ytimg\.com/);
});

test("one group per member, several stories each, oldest first; your own first; hidden members left out", () => {
  // Newest first, as the database gives them.
  const rows = [row("5", B, ["image"]), row("4", A, ["image", "image"]), row("3", ME, ["image"]), row("2", A, ["video"]), row("1", B, ["image"])];
  const g = S.groupStories(rows, "https://x", { viewerId: ME });
  assert.deepEqual(g.map((x) => x.name), ["Me", "Yang", "Mitch"]);
  assert.equal(g[0].own, true);
  const mitch = g[2];
  assert.equal(mitch.items.length, 3);
  assert.deepEqual(mitch.items.map((i) => i.postId), ["2", "4", "4"], "oldest post first, a post's photos in order");
  assert.equal(S.groupStories(rows, "https://x", { hide: new Set([A]) }).some((x) => x.name === "Mitch"), false);
  const many = Array.from({ length: 14 }, (_, n) => row(String(n).padStart(2, "0"), A, ["image"]));
  assert.equal(S.groupStories(many, "https://x")[0].items.length, S.STORIES_PER_MEMBER);
});

test("sounds: FLAME PH's own list, files present, free to use; a story keeps only a known sound", async () => {
  assert.ok(sounds.mod.STORY_SOUND_KEYS.length >= 8);
  for (const k of sounds.mod.STORY_SOUND_KEYS) {
    assert.match(k, /^[a-z0-9-]{1,40}$/, "fits the 0068 check");
    assert.ok((await stat(new URL(`../public/sounds/stories/${k}.mp3`, import.meta.url))).size > 50_000, k);
  }
  assert.match(await read("public/sounds/stories/LICENSE.txt"), /CC0/);
  assert.match(await read("scripts/make-story-sounds.py"), /no samples, no recordings and no music by anyone else/);
  const s = S.postStories(row("6", A, ["image"], { story_sound: "kapihan-lofi" }), "https://x", { absolute: true })[0].sound;
  assert.deepEqual(s, { id: "kapihan-lofi", title: "Kapihan Lo-fi", url: "https://www.flameph.org/sounds/stories/kapihan-lofi.mp3" });
  assert.equal(S.postStories(row("7", A, ["image"], { story_sound: "../evil" }), "https://x")[0].sound, null);
});

test("0068 only adds a checked sound column, with an undo", async () => {
  const m = await read("supabase/migrations/0068_story_sounds.sql");
  assert.match(m, /add column if not exists story_sound text;/);
  assert.match(m, /story_sound is null or story_sound ~ '\^\[a-z0-9-\]\{1,40\}\$'/);
  assert.doesNotMatch(m, /\b(drop table|delete from|truncate)\b/i);
  await stat(new URL("../supabase/rollback/0068_story_sounds_undo.sql", import.meta.url));
  // Works before 0068 is applied: posting and reading retry without the column.
  assert.match(await read("src/app/account/feed-actions.ts"), /\/story_sound\/\.test\(error\.message\)/);
  assert.match(await read("src/lib/stories-server.ts"), /\/story_sound\/\.test\(error\.message\)/);
  assert.match(await read("src/app/api/ecosystem/stories/route.ts"), /\/story_sound\/\.test\(error\.message\)/);
});

test("a story reply is a chat message that says which story it answers", async () => {
  const t = S.storyReplyText("  Interested! 🙋 ", "Aircon cleaning, 26 na lang!", "abc");
  assert.match(t, /^Interested! 🙋\n\n↪ Replied to your story "Aircon cleaning, 26 na lang!": https:\/\/www\.flameph\.org\/stories\/abc$/);
  const a = await read("src/app/account/message-actions.ts");
  assert.match(a, /export async function replyToStory/);
  assert.match(a, /post\.author_id === user\.id\) return \{ ok: false/);
  assert.match(a, /rpc\("start_conversation"/);
});

test("the viewer: one plain file every site can copy, full screen, gestures, keys, sound, reactions, replies", async () => {
  const v = await read("src/lib/story-viewer.js");
  assert.doesNotMatch(v, /^\s*(import|export)\s/m, "no imports, so the other sites copy it as is");
  assert.match(v, /root\.FlameStoryViewer = \{/);
  assert.match(v, /position:fixed;inset:0/);
  for (const t of ['"ArrowRight"', '"ArrowLeft"', '"Escape"', "prefers-reduced-motion", "pointerdown", "visibilitychange", "showModal"]) assert.ok(v.includes(t), t);
  for (const t of ['kind: "like"', 'kind: "love"', 'kind: "helpful"', "Interested!", "How much?", "Reply to "]) assert.ok(v.includes(t), t);
  assert.match(v, /MUTE_KEY = "flame_story_muted_v1"/);
  assert.match(v, /function safeUrl/);
  assert.doesNotMatch(v, /\.innerHTML = [^;]*(caption|\.name)/, "member text goes in with textContent only");
  // flameph.org: a tap opens the viewer, not the post.
  assert.match(await read("src/components/stories/StoriesRow.tsx"), /openStories\(groups, n, first/);
  assert.match(await read("src/components/stories/open-stories.ts"), /saveReaction\(it\.postId, kind\)/);
});

test("the stories API gives each member several stories with sounds and the flameph.org story link", async () => {
  const r = await read("src/app/api/ecosystem/stories/route.ts");
  assert.match(r, /storyUrl: storyHref\(i\.postId, true\)/);
  assert.match(r, /absolute: true/);
  assert.match(r, /picture: first\.picture, video: first\.video/, "older pages keep working");
});
