# FLAME PH Chat: launch switches, 2-week pilot and rollback

Owner's brief, 23 Dec 2026. Chat lives at flameph.org/messages. Phases 1 to 6 are already live for every member.
This launch step adds switches, a measured pilot and written undo steps. Nothing is turned on for everyone without the
owner's yes.

## 1. Switches (Admin > Chat launch)

Each part of chat can be **Off**, **Pilot only** or **Everyone**. No redeploy: chat pages read the switch on every visit,
and the database checks the same switch, so a switched-off feature can't be used by calling the database directly.

| Switch | What it covers | When off |
|---|---|---|
| Phase 1 `live` | New messages appear at once, "is typing" | Chats still work; new messages show within 20 seconds |
| Phase 2 `hub` | Other sites' chats listed in /messages and its count | Hidden here; each site's own inbox works as before |
| Phase 3 `comforts` | Photos, PDFs, voice notes, replies, reactions, pin/mute/search | Text only. Files already sent still show; reactions hidden (not deleted). New ones refused by the database |
| Phase 4 `groups` | Group chats and announcement channels | "Paused" screen; old group messages kept; new ones refused by the database |
| Phase 5 `team` | Shared Business inbox | The owner answers business chats from /messages (as before Phase 5); staff notes refused |
| Phase 6 `languages` | Taglish/Bisaya chat words, Translate | English words, no Translate (the Translate server route also refuses) |
| Pilot `metrics` | Pilot measuring | Nothing measured |

Starting values (database update 0073): every phase **Everyone** (today's chat), measuring **Off**.
"Turn everything back to today" on the admin screen restores exactly that in one tap.

How fast a change takes effect:
- Saved on the admin screen: the next chat page a member opens. A chat screen that is already open keeps its live
  connection until it is closed or reloaded; the database refuses switched-off features at once either way.
- Changed directly in the Supabase table instead: the database at once; pages within 5 minutes (settings cache).

Not covered by these switches (say so honestly): the chat pages on MarketplacePH, Manager's Pizza and NegosyoDepot
themselves. Each site keeps its own messages and its own inbox; these switches only change what flameph.org shows and
accepts. The "greeting" and "away" messages that the database sends for a business are not stopped by `team`.

## 2. The pilot (2 weeks)

**Who:** one FLAME chapter, one MarketplacePH store, one Manager's Pizza branch, one NegosyoDepot supplier. Add each
person on Admin > Chat launch > Pilot members (email or FLAME PH member code). Aim for at least 10 people in total so
"9 in 10" means something.

**Steps**
1. Day 0: owner says yes; database update 0073 is applied (with a backup first, like earlier updates).
2. Add the pilot members. Set **Pilot measuring** to **Pilot only**. Leave every phase on **Everyone** unless the owner
   wants a phase tried by the pilot first (then set that phase to **Pilot only**).
3. Tell the pilot members (message or meeting): what to try, the "Something wrong with chat?" form at the bottom of
   Messages, and that only numbers are measured, never what they write.
4. **Drop-signal test** (once in week 1, once in week 2), done by the pilot lead with two phones, A and B:
   - On A, open the chat with B. Send messages numbered 1 to 50. After every 5 messages, switch A to airplane mode for
     10 to 20 seconds, keep sending, then switch it back. Also try once on a weak signal (far from the router).
   - Every bubble on A must end as **Sent** or show **Didn't send** with **Retry**. Tap Retry on every one.
   - On B, check that 1 to 50 are each there exactly once.
   - A **lost message** is one that A showed as Sent (or that vanished from A) but never reached B, or that arrived twice.
     Target: **0**. Write the result in the pilot sheet (date, phones, network, lost count).
   - Why this works: every message carries an id made on the phone, so a Retry after a weak signal can't make a second
     copy (Phase 1, 0066), and a failed send stays on screen with Retry.
5. **Task test** (week 2): the pilot lead watches each pilot member, one at a time, do three tasks without help:
   find a supplier, ask a price, open the quote. Write yes/no per member in the pilot sheet. Target: **9 in 10** finish
   all three without help.
6. Check Admin > Chat launch > Pilot numbers each day. Read every complaint.
7. Day 15: owner reviews the numbers and decides (see section 4).

**What is measured, and how**
- *Send to arrival*: on the sender's own phone, from tapping Send to the same message coming back over the live
  connection. One clock, so phones with a wrong time don't spoil it. It covers the whole trip the other phone depends
  on (phone, FLAME PH server, database, live service). A message that never comes back live within 60 seconds is saved
  as "no echo" and counts as slower than 2 seconds. Target: **95% under 2 seconds**, judged after 200 timed messages.
- *Failed sends*: each time a bubble shows "Didn't send", with the reason code (offline, rate limit, blocked...).
- *Unread mismatches*: each time Messages opens, the top-bar number is compared with the chats the list shows as
  unread. A mismatch is "the top bar says unread but the list shows none" or the reverse.
- *Complaints*: the "Something wrong with chat?" form (fixed reasons plus an optional note, 5 a day at most).
- Saved: numbers and short codes only. Never message text, never who the chat is with. Members can't read any row,
  not even their own; only admins see the report.
- Not measured automatically: the drop-signal test and the task test (people do those, steps 4 and 5).

## 3. If something goes wrong: rollback steps

Fastest first. Each step keeps every message.

1. **Switch it off** (seconds): Admin > Chat launch, set the misbehaving part to **Off**, or tap **Turn everything back
   to today**. No redeploy.
2. **Old inboxes**: the inboxes on MarketplacePH, Manager's Pizza and NegosyoDepot keep working whatever the switches
   say; members can carry on there.
3. **Undo the code**: open a revert pull request for the launch PR and merge it; Vercel deploys main as usual. Without
   0073's code, chat works exactly as before this PR (all phases on).
4. **Undo the database update** (only after step 3): run `supabase/rollback/0073_chat_launch_undo.sql` in the Supabase SQL
   editor. It first copies the pilot members, the pilot numbers and the switch settings into schema
   `backup_0073_undo`, then removes the switches, the database checks and the two pilot tables.

**What happens to messages sent during the pilot**
- They are ordinary messages, saved in each site's own database (flameph.org messages in FLAME PH's database; a
  MarketplacePH, Manager's Pizza or NegosyoDepot chat in that site's database). No message is copied between sites.
- No switch and no undo step deletes or changes a message, a photo, a group message or a staff note. While Phase 3 is
  off, reactions are hidden from view, not deleted; they show again when it is back on. While Phase 4 is off, group
  messages stay saved and show again when it is back on.
- Members keep their chats after the pilot, whatever the decision.
- The pilot numbers hold no message text. After the owner keeps the final report, delete them (the undo file keeps a
  copy in `backup_0073_undo`; drop that schema when the report is safe).

## 4. Decision after the pilot

Bring to the owner: the pilot numbers against the three targets, the complaint list, the drop-signal and task results,
and a recommendation. Then the owner decides whether to promote chat to everyone (for example, links from the other
sites' inboxes to flameph.org/messages, a public announcement). Nothing is promoted without that yes.

## 5. Calls and Private chat

Priced, not built: see [CHAT_CALLS_AND_PRIVATE_CHAT_PRICING.md](CHAT_CALLS_AND_PRIVATE_CHAT_PRICING.md).

## 6. Call switches (Phase 7, database update 0074)

Four more switches on Admin > Chat launch, under **Calls (Phase 7)**. All start **Off**.

| Switch | What it covers | Notes |
|---|---|---|
| `voice_calls` | One-to-one voice calls between two people who already chat | Not built yet (Call button comes in Step 5). Keep Off. |
| `call_relay` | The rented call helper (Cloudflare TURN) for phones that can't connect directly | Built in Step 7 (see section 7). Press "Test the call helper" before turning it on. |
| `video_calls` | Video calls | **Locked off** (screen and database) until the owner approves the higher-tier rules and cost (Step 15). |
| `group_calls` | Group calls | **Locked off**, same. |

"Turn everything back to today" also turns every call switch off.

Call history is the new `calls` table: who called whom, in which chat, voice or video, when it rang, was answered and
ended, the length, how it ended, and direct or relay. Never sound, recordings, phone numbers or internet addresses.
Row level security is on; a member reads only their own calls; nobody writes rows from the website yet; the server key
has no rights on it. Undo: `supabase/rollback/0074_call_switches_undo.sql` (copies the call history to
`backup_0074_undo` first).

## 7. Call helper and monthly cap (Phase 7 Step 7, database update 0077)

- **Settings (owner enters the values):** `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_KEY_API_TOKEN` in Vercel >
  flameph-web2 > Settings > Environment Variables (Production and Preview), then Redeploy. The values are read only on
  the server (`src/lib/call-relay-server.ts`) and are never sent to a phone, saved or logged.
- **Pass:** `POST /api/calls/relay-pass {call}` gives a 2-hour helper pass only to a signed-in person in that call
  (read with their own sign-in), while it rings or was just answered, when the 0075 rules still say ok, the
  `call_relay` switch is on for them, and the month is under the cap. The pass is cancelled when the call ends.
- **Direct first:** phones get STUN + the pass and let the browser pick (phone to phone always wins when it works).
  After connecting, the phone reads the TYPE of the chosen route and calls `set_call_route(call, 'relay')`.
- **Numbers only:** `call_relay_months` (admin read only): direct calls, helper calls, helper seconds per month.
- **Cap:** settings row `call_relay_cap` (₱500, admin only). `call_relay_state()` = ok / near (80%) / reached.
  Estimate: helper seconds × 100 kbit/s × 2 phones, USD 0.05/GB, ₱60/USD, Cloudflare's free 1,000 GB ignored.
  At reached: no new passes; phone-to-phone calls and text chat keep working. Admins get one warning at 80% and one
  at the cap (Inbox, phone, email).
- **Test:** Admin > Chat launch > "Test the call helper" connects two test lines in the admin's own browser, forced
  through the helper (works with the switch Off). Admins can also force their own real call through the helper by
  setting `localStorage.flame_call_test_relay = "1"` in that browser.
- **Undo:** `supabase/rollback/0077_call_relay_undo.sql` (copies the monthly numbers to `backup_0077_undo` first).

## 8. Call spending card and auto-stop (Phase 7 Step 8, database update 0078)

- **Where:** Admin > Chat launch > "Call spending (Cloudflare call helper)". Admins only.
- **What it shows:** this month's helper minutes and GB, the estimated cost in pesos (on the safe side: it ignores
  Cloudflare's free 1,000 GB), the cap, a bar with marks at 50%, 75% and 90%, and earlier months.
- **Warnings:** admins get one Inbox notice, phone alert and email at 50%, 75%, 90% and at the cap. Each is sent once a
  month. Checked at the end of every helper call and by the hourly job `/api/cron/call-spend` (needs `CRON_SECRET`).
- **At the cap:** no new helper passes. Phone-to-phone calls and text chat keep working. The caller sees
  "The call helper is paused until next month. Your chat still works."
- **Play safe:** if the cap setting or the call counter is missing, the state is "unknown" and no helper passes are given.
- **Changing the cap:** admins only, and a reason (5 to 200 letters) is required. Who, before, after and why go in the
  audit log, and the last 5 changes show on the card.
- **Undo:** `supabase/rollback/0078_call_spend_undo.sql` (keeps a copy in `backup_0078_undo`).

## 9. Browser help card (Phase 7 Step 9, no database change)

- **Switch:** "Browser help card" in Admin > Chat launch (`call_browser_help`), starts **Off**. Off = the old one-line note.
- **When:** only after the person taps Call (or Answer). We check what the browser can do (microphone and call support,
  secure page, internet, the microphone answer already given). This never asks for the microphone.
- **Three kinds:** can't do calls here (Open FLAME PH CHAT, Copy link, the app's "Open in browser" steps), microphone off
  (steps to allow it, Try again), no internet (Try again). All have "Continue messaging". English and Filipino.
- **Link:** only `/messages/<chat id>` on this site. Signed out, it goes to sign-in and back to the same chat. It never
  starts a call by itself. Open FLAME PH CHAT uses a Chrome link on Android and Safari's link on iPhone, only on tap.

## 10. Quick inbox and partner-site links (Phase 7 Step 10, database update 0079)

- **Switch:** "Quick inbox" in Admin > Chat launch (`quick_inbox`), starts **Off**. Off = Messages as before, and the
  partner sites show no FLAME PH links (they read `/api/ecosystem/chat-links`, which says only off/pilot/everyone).
- **Messages list:** Reply (quick reply without opening the chat) and 📞 on chats where a call is allowed. Partner-site
  chats get 💬 and 📞 "on FLAME PH". "Open FLAME PH CHAT" appears once `NEXT_PUBLIC_CHAT_APP_URL` is set (Step 11).
- **Partner links:** `/messages/link/<site>/<ref>` (ref = the site's own chat id it already sends to the one inbox).
  `start_linked_chat` (0079) opens the FLAME PH chat only for the two people in that chat; anyone else gets
  "not in chat"; a team chat gets "continues on the other site". A Call link opens the chat with "Tap Call"; it never
  starts a call. New chats are normal message requests (no one is marked accepted).
- **Undo:** `supabase/rollback/0079_partner_chat_links_undo.sql`.

## 11. chat.flameph.org, the full chat app (Phase 7 Step 11, no database change)

- **What it is:** the same website at a second address. Same sign-in, same database, same chats, unread counts and
  call history. Nothing is copied. On `chat.*` the middleware marks the request (`x-flame-chat-app`), short addresses
  map to the /messages pages (`/c/<chat>`, `/g/<group>`, `/calls`, `/settings`), and other site pages go to flameph.org.
- **Switch:** "Full chat app" in Admin > Chat launch (`full_chat_app`), starts **Off**. Off = chat.flameph.org shows a
  short "coming soon" page and flameph.org/messages has no link to it.
- **Shared sign-in:** `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` (`.flameph.org`) puts the sign-in pass on the whole domain. A
  member's old pass moves over on their next visit. Log out on either address ends the sign-in on both.
- **Calls:** the call box lives in the site frame (`CallDock`), so moving between chat pages keeps the call going. A
  "Make small" bar keeps Mute and End in reach. Moving to the other address during a call opens a new tab.
- **Owner steps (owner does these, in this order):**
  1. Vercel > flameph-web2 > Settings > Domains: add `chat.flameph.org`.
  2. Domain registrar DNS: add the record Vercel shows (CNAME `chat` -> `cname.vercel-dns.com`).
  3. Vercel > Settings > Environment Variables (Production): `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` = `.flameph.org`,
     `NEXT_PUBLIC_CHAT_APP_URL` = `https://chat.flameph.org`. Redeploy.
  4. Supabase > Authentication > URL Configuration > Redirect URLs: add `https://chat.flameph.org/**`.
  5. Admin > Chat launch: "Full chat app" to Pilot, test, then Everyone.
- **Undo:** switch Off. To stop sharing the sign-in, remove `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` and redeploy (members sign
  in once more).

## 12. Install FLAME PH CHAT and call alerts (Phase 7 Step 12, no database change)

- **Install:** chat.flameph.org has its own app settings (`chatAppManifest` in `src/lib/app-manifests.ts`): name
  "FLAME PH CHAT", the same icons, opens on the chat list. The install card shows on the chat list once per phone
  (counted after 3 seconds on screen, or a tap), never when installed. Android/computer Chrome: Install button.
  iPhone Safari: Share > Add to Home Screen. Other iPhone browsers / in-app browsers: open in Safari or Chrome first.
  Settings keeps an install section.
- **Call alerts:** Chat settings > Call alerts. The phone asks to allow alerts only after the button, which says the
  alert reads only "Incoming call on FLAME PH". Tapping opens the chat with `?answer=<call>`: answered only if the call
  is still ringing and allowed, else "Missed call". A ring alert lives 60 seconds (`CALL_ALERT_TTL`).
- **One alert per phone:** the cookie `flame_push_ep` (shared by both addresses) remembers the phone's newest alert
  sign-up; the older one is removed. iPhone home-screen apps keep separate cookies, so two installed apps there can
  still both alert (not fixed).
- **Nothing private on the phone:** unsent chat drafts are kept only while the tab/app is open (sessionStorage); old
  saved drafts are removed. The app worker never saves pages.
- **Logo and menu:** the official FLAME PH logo with a CHAT tag, and the flameph.org burger menu at every width.
