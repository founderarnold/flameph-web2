// Owner, 22 Dec 2026: "once a user clicks the workspace, or the notifications, or the inbox or the requests, the
// screen always goes back to the homescreen". Cause: the phone Back helper sent the member to the Home feed on ANY
// popstate on a top-level page, and tapping the Inbox's own section links (#notifications, #requests...) fires one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");

test("no popstate listener in the tab bar can send a member to the Home feed", async () => {
  const nav = await read("src/components/shell/MemberTabsNav.tsx");
  assert.doesNotMatch(nav, /addEventListener\("popstate"/);
  assert.doesNotMatch(nav, /router\.replace\(FEED\)/);
  // the Home step under a first-opened top-level page is added once per browser tab, never on later pages
  assert.match(nav, /first = !window\.sessionStorage\.getItem\(VISIT\)/);
});

test("the Inbox section buttons stay plain in-page links (they only scroll)", async () => {
  const inbox = await read("src/app/(member)/workspace/inbox/page.tsx");
  for (const h of ["#leads", "#quotes", "#requests", "#notifications"]) assert.ok(inbox.includes(`href: "${h}"`), h);
});

test("pressing a button never waits for the other member's push and email", async () => {
  const notify = await read("src/lib/notify.ts");
  assert.match(notify, /export function notifyLater/);
  assert.match(notify, /after\(async \(\) =>/);
  for (const f of ["people-actions", "record-actions", "moderation-actions", "group-order-actions"]) {
    assert.doesNotMatch(await read(`src/app/account/${f}.ts`), /await notify\(/, f);
  }
  assert.match(await read("src/app/account/message-actions.ts"), /after\(async \(\) => \{\s*const \{ data: c \}/);
});

test("Add friend, Confirm, Cancel and Delete change on screen at once", async () => {
  for (const f of ["src/components/people/PersonTile.tsx", "src/components/people/RelationshipActions.tsx", "src/app/(member)/workspace/inbox/page.tsx"]) {
    assert.match(await read(f), /<FriendNowButton /, f);
  }
});
