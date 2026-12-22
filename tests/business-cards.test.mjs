// 0064: business cards, real photos on members and mutual friends, and the Facebook-style Friends page (owner ask,
// 22 Dec 2026). The database rules are tested on a local copy with supabase/tests/0064-database-tests.sql (22 checks).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const load = async (p) => {
  const js = ts.transpileModule(await read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
};
const U = await load("src/lib/people-ui.ts");

test("initials work for every name, so no member shows a blank circle", async () => {
  const ui = await read("src/components/ui.tsx");
  // The same rule as initialsOf in ui.tsx (that file imports React components, so it is checked by its source too).
  assert.match(ui, /\\p\{L\}\/u\.test\(w\)/);
  assert.match(ui, /return letters \|\| "\?"/);
  const initialsOf = (name) => {
    const words = (name || "").replace(/^(Dr\.|Mr\.|Ms\.|Mrs\.|Engr\.|Atty\.)\s*/i, "").split(/[\s,]+/)
      .filter((w) => /^\p{L}/u.test(w) && !/^(ECE|MBA|CPA|PhD|Jr\.?|Sr\.?)$/i.test(w));
    return words.slice(0, 2).map((w) => Array.from(w)[0].toLocaleUpperCase("en-PH")).join("") || "?";
  };
  assert.equal(initialsOf("mac william soriano"), "MW");
  assert.equal(initialsOf("李开鑫"), "李");
  assert.equal(initialsOf("ARRANGUEZ, Kalvin"), "AK");
  assert.equal(initialsOf("Lizel boncodin"), "LB");
  assert.equal(initialsOf(""), "?");
});

test("Friends and followers are told apart in words", () => {
  assert.equal(U.connectionLabel({ friend: "friends", following: true, followsYou: true }), "Friends");
  assert.equal(U.connectionLabel({ friend: "none", followsYou: true }), "Follows you");
  assert.equal(U.connectionLabel({ friend: "none", following: true }), "You follow them");
  assert.equal(U.connectionLabel({ friend: "none", following: true, followsYou: true }), "You follow each other");
  assert.equal(U.connectionLabel({ friend: "received" }), "Wants to be your friend");
  assert.equal(U.connectionLabel({ friend: "none" }), null);
  assert.equal(U.mutualLabel(1), "1 mutual friend");
  assert.equal(U.mutualLabel(0), null);
  assert.deepEqual(U.FRIEND_TABS.map((t) => t.key), ["home", "requests", "suggestions", "all", "followers", "following", "privacy"]);
  assert.equal(U.isFriendTab("<script>"), false);
});

test("0064 is additive, members only, and never shows contact details or the points balance", async () => {
  const m = await read("supabase/migrations/0064_member_business_cards.sql");
  assert.doesNotMatch(m, /\b(drop table|delete from|truncate|alter table)\b/i);
  for (const f of ["member_photos\\(uuid\\[\\]\\)", "mutual_friends\\(uuid\\[\\]\\)", "member_business_card\\(text\\)"]) {
    assert.match(m, new RegExp(`revoke all on function public\\.${f} from public, anon;`));
    assert.match(m, new RegExp(`grant execute on function public\\.${f} to authenticated;`));
  }
  assert.match(m, /revoke all on function public\.member_photo_of\(uuid\) from public, anon, authenticated;/);
  assert.match(m, /is_blocked_between\(who, me\)/);
  assert.doesNotMatch(m, /'mobile'|'email'|'balance'|'spent'/);
  assert.match(m, /googleusercontent\\\.com\|fbsbx/, "only sign-in photo hosts");
  const undo = await read("supabase/rollback/0064_member_business_cards_undo.sql");
  assert.match(undo, /drop function if exists public\.member_business_card\(text\)/);
});

test("every photo and name opens the business card; the card links to the listing and mini-website", async () => {
  assert.match(await read("src/lib/card-links.ts"), /`\/card\/\$\{id\}`/);
  const card = await read("src/components/shell/MemberCard.tsx");
  assert.match(card, /const href = cardHref\(b\.owner_id\)/);
  assert.doesNotMatch(card, /b\.slug \?/, "members without a listing open too");
  const tile = await read("src/components/people/PersonTile.tsx");
  assert.match(tile, /const href = cardHref\(p\.id\)/);
  const page = await read("src/app/(member)/card/[key]/page.tsx");
  assert.match(page, /requireUser\(here\)/, "members only");
  const view = await read("src/components/people/BusinessCardView.tsx");
  for (const t of ["View in Business directory", "Visit mini-website", "FLAME PH badges and rewards", "Points earned", "Trust badge", "Work together",
    "Ask for a quote", "Group order", "Activity on FLAME PH", "follower", "following"]) assert.ok(view.includes(t), t);
  assert.match(view, /pointLevel\(card\.points_earned\)/);
  assert.match(view, /minisiteUrl\(s\.slug\)/);
});

test("Friends page: Facebook layout, requests, suggestions with Remove, followers apart from Friends", async () => {
  const f = await read("src/app/(member)/friends/page.tsx");
  for (const t of ["People you may know", "Friend requests", "All friends", "Followers", "Following", "Friend or follower: what&apos;s the difference?", "Add your photo"]) assert.ok(f.includes(t), t);
  assert.match(f, /<RemoveSuggestion /);
  assert.match(f, /<DeleteRequest /);
  assert.match(f, /followerIds\(supabase, user\.id\)/);
  assert.match(f, /mutualFriends\(supabase, ids\)/);
  const d = await read("src/components/people/Dismiss.tsx");
  assert.match(d, /localStorage/);
  assert.doesNotMatch(d, /fetch\(|"use server"/, "Remove only hides on this device");
  const members = await read("src/app/members/page.tsx");
  assert.match(members, /friend=\{lists\.available \?/);
  assert.match(members, /aria-label="Your connections"/);
});
