// Speed and the phone's Back button (owner, 22 Dec 2026): pages were slow to open, a business card took long to show,
// and Back from a card lagged, landed on the same card again or left the app.
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const exists = (p) => access(new URL(`../${p}`, import.meta.url)).then(() => true, () => false);

test("pages run in Singapore, next to the database, not in the United States", async () => {
  assert.deepEqual(JSON.parse(await read("vercel.json")).regions, ["sin1"]);
});

test("a tap shows a loading screen at once on member pages, Friends, business cards and My account", async () => {
  for (const p of ["src/app/(member)/loading.tsx", "src/app/(member)/friends/loading.tsx", "src/app/(member)/card/[key]/loading.tsx", "src/app/account/loading.tsx",
    // Inside a section too (22 Dec 2026): Inbox ↔ Workspace, Messages → a conversation, Requests → a request.
    ...["workspace", "messages", "requests", "records", "group-order", "groups"].map((d) => `src/app/(member)/${d}/loading.tsx`)]) {
    assert.ok(await exists(p), p);
  }
  // Public pages (news, business pages) keep no loading screen, so a missing page still answers "not found" to search engines.
  assert.equal(await exists("src/app/loading.tsx"), false);
  assert.equal(await exists("src/app/members/loading.tsx"), false);
});

test("the sign-in is checked once per request and the card is read at the same time", async () => {
  const auth = await read("src/lib/auth.ts");
  assert.match(auth, /export const getSession = cache\(/);
  assert.match(auth, /export const requestClient = cache\(createClient\)/);
  const card = await read("src/app/(member)/card/[key]/page.tsx");
  assert.match(card, /Promise\.all\(\[requireUser\(here\), supabase \? businessCard\(supabase, key\)/);
  const friends = await read("src/app/(member)/friends/page.tsx");
  assert.match(friends, /supabase\.rpc\("suggest_members", \{ max_rows: 50 \}\)/);
});

test("Friend and Follow buttons replace the page in the history instead of adding the same card again", async () => {
  const people = await read("src/app/account/people-actions.ts");
  assert.equal((people.match(/RedirectType\.replace/g) ?? []).length, 2);
  assert.match(await read("src/app/account/onboarding-actions.ts"), /redirect\(back, RedirectType\.replace\)/);
});

test("a business card has a visible way back to the list, top and bottom, and in its loading screen", async () => {
  const view = await read("src/components/people/BusinessCardView.tsx");
  assert.equal((view.match(/<BackToList/g) ?? []).length, 2);
  assert.match(await read("src/components/loading/PageSkeletons.tsx"), /<BackToList \/>/);
  const back = await read("src/components/people/BackToList.tsx");
  for (const t of ["Back to Friends", "Back to Find members", "See all Friends", "router.back()"]) assert.ok(back.includes(t), t);
  assert.match(await read("src/app/layout.tsx"), /<NavTrail \/>/);
});
