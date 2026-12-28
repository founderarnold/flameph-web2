// Owner ask 16 Dec 2026: "Add FLAMEPH at my phone's home screen" + "Copy link & share FLAME PH to a friend" in the phone
// menu, right after "Ano ang gusto mong gawin?", reusing the existing invite tracking and points (50 per friend, owner kept).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const body = read("src/components/MobileMenuBody.tsx");
const comp = read("src/components/MenuInstallShare.tsx");
const lib = read("src/lib/install-prompt.ts");

test("the two buttons sit right after the goal tiles, for visitors and members", () => {
  const goals = body.indexOf("data-menu-goals");
  const btns = body.indexOf("<MenuInstallShare signedIn={signedIn} code={member?.code} />");
  const home = body.indexOf("data-menu-home");
  assert.ok(goals > 0 && btns > goals && btns < home);
  assert.match(comp, /Add FLAMEPH at my phone's home screen/);
  assert.match(comp, /Copy link & share FLAME PH to a friend/);
});

test("install: Chrome's own box when offered, steps for iPhone Safari, other iPhone browsers, in-app browsers and Android", () => {
  assert.match(read("src/components/RegisterSW.tsx"), /captureInstallPrompt\(\)/);
  assert.match(lib, /beforeinstallprompt/);
  assert.match(lib, /e\.preventDefault\(\)/);
  assert.match(comp, /await evt\.prompt\(\)/);
  for (const d of ["iphone-safari", "iphone-other", "inapp", "android"]) assert.match(comp, new RegExp(`device === "${d}"`));
  assert.match(comp, /Add to Home Screen/);
});

test("share: member link carries their code, visitors get the site; SMS and Messenger", () => {
  const kit = read("src/lib/share-kit.ts");
  assert.match(kit, /\/join\?ref=\$\{code\.toUpperCase\(\)\}/);
  assert.match(kit, /sms:\?&body=/);
  assert.match(kit, /fb-messenger:\/\/share\/\?link=/);
  assert.match(comp, /\["sms", "messenger", "facebook"\]/);
  assert.match(comp, /copyText\(link\)/);
});

test("points: the existing 50-per-friend rule, explained in plain words; no new database change", () => {
  assert.match(read("src/lib/growth.ts"), /referral: 50/);
  assert.match(comp, /POINTS\.referral/);
  assert.doesNotMatch(comp, /\b100 points\b/);
  const rewards = read("src/app/account/rewards/page.tsx");
  assert.match(rewards, /id="points-tips"/);
  // The friends list is shared with My links since 28 Dec 2026.
  assert.match(rewards, /invitedFriends\(user\.id\)/);
  const friends = read("src/lib/invited-friends.ts");
  assert.match(friends, /\.eq\("referred_by", uid\)/);
  assert.match(friends, /email_confirmed_at/);
});
