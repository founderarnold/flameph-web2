# Share and earn (Ibahagi at kumita)

FLAME Earn plan v3.0, owner approved 22 Dec 2026. Database update `supabase/migrations/0063_share_and_earn.sql`
(not applied to any live database; the owner decides). Switch: Admin > Share and earn (starts OFF).

## Rules
- **One points balance.** Rewards are rows in `ecosystem_point_events` (client `share`). They start `pending`
  ("Nakareserba"), are never counted in `member_points()` until approved, then become `counted`.
- **Sponsors never spend their own points.** Each paying tier (profiles.tier starter, micro, neo, pro, champion) gets a
  monthly award allowance (campaign capacity) set in Admin. Calendar month, Philippine time, no rollover. Ending a
  campaign gives what is left back for the same month only. No transfer, purchase or top-up exists.
- **Verified visit:** a different confirmed member, signed in to FLAME PH, opens `https://www.flameph.org/s/<code>`.
  Once per person per campaign per week (Monday to Sunday, Manila). Not the sharer, not the business owner, not the same
  device (a random first-party cookie, stored only as a hash). Approved after `visit_hold_days` (default 2).
- **Completed sale:** MarketplacePH only (the only site whose orders record disputes). The share link carries `?fse=<code>`
  to MarketplacePH, which calls `POST /api/ecosystem/share-sales` (signed, purpose `share-sale`) when the order completes,
  and again with `void` if it is disputed, refunded or cancelled. Approved `sale_hold_days` (default 14, MarketplacePH's dispute window) after completion.
  If the buyer's visit already earned the sharer visit points, the sale adds only the difference.
- **Daily limit:** up to `daily_campaigns` (default 5) different campaigns per member per Manila day, counted when a
  member first gets the link of a campaign that day, across all four websites (all links are made on flameph.org).
- **Points only.** No peso value is shown anywhere until the owner approves a redemption basis.
- Every campaign is reviewed by an admin before it goes live. Admins can reverse a reward (history is kept).

## Pages
- `/account/rewards/share` offers, reserved points, history; `/account/rewards/share/<id>` one offer with a sticky share button.
- `/account/rewards/sponsor` sponsor view: one headline number, campaigns, "See the breakdown", new campaign form.
- `/s/<code>` the link; `/s/<code>/open` for signed-out visitors (sign in first, or just open the offer).
- `/admin/share-earn` switch, allowances, review queue, reverse a reward.
- `GET /api/ecosystem/share-earn?site=negosyodepot|marketplaceph|managerspizza` live offers for the other sites' cards.
- Cron `/api/cron/share-earn` hourly: approves what is ready, ends last month's campaigns, sends "+N points, kumpirmado na".

## Before turning it on
Apply 0063 (backup first), then merge, then turn the switch on in Admin. Set the allowances. The site PRs
(marketplaceph, negosyodepot, managerspizza) show "coming soon" until the switch is on, so they can merge in any order.
Tests: `npm test` (tests/share-earn.test.mjs) and, on a local copy only, `supabase/tests/0063-database-tests.sql`.

## One share sheet and My links (step 3 of the share links review, 28 Dec 2026)
- **Every Share button opens the same sheet** (`src/components/share/ShareSheet.tsx`, rules in `src/lib/share-kit.ts`): Share now,
  Copy, Messenger, Facebook, Viber, SMS, more apps and a QR picture. New share buttons use `ShareAction`; don't build others.
  Not moved yet: the business calculators, RideSafe and call links, which only use the phone's own share list.
- **`/account/links` (My links):** the member's invite link, their offer links and their business pages, with Opened, Joined,
  Visited, Bought and points. Read with the member's own login.
- **Opened** needs database update `0082_share_link_opens.sql`. Before it is applied the page says "Soon" and nothing is counted.
  Numbers only, once per person per link per Manila day, no robots or chat previews, never the owner. Opens give no points.
- **Offer links:** the chat preview shows the product's photo (or the business's). A friend who joins from the offer page is
  credited to the sharer like an invite. Ended, paused or last month's offers say so and show up to three live ones.
