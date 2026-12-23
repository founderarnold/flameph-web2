# Voice/video calls and "Private chat": prices for the owner's decision

Prepared 23 Dec 2026. Nothing here is built. Prices are from the providers' own pages on that date (links below) and
can change; check them again before signing up. Where a number is my estimate, it says so.

## 1. Voice and video calls (a ready service, not built from scratch)

| | Daily | LiveKit Cloud |
|---|---|---|
| Free each month | 10,000 participant-minutes | "Build" plan: 5,000 participant-minutes, 50 GB data |
| Video call | US$0.004 per participant-minute | "Ship" plan US$50/month: 150,000 minutes and 250 GB included, then US$0.0005/minute and US$0.12/GB |
| Voice-only call | US$0.00099 per participant-minute (if any video is sent, the video price applies) | same minutes; much less data |
| Bigger volume | discounts through sales | "Scale" plan US$500/month: 1.5 million minutes, 3 TB |
| Recording (not needed now) | US$0.01349 per recorded minute | from US$0.015 per minute (video) |

A *participant-minute* is one person in a call for one minute: a 10-minute call between 2 people = 20.

**What it would cost (my estimates, 1-to-1 calls of 10 minutes; LiveKit data assumes about 1 Mbps of video per person,
about 7.5 MB a minute, which is an assumption to check in a test call):**

| Calls a month | Kind | Participant-minutes | Daily | LiveKit |
|---|---|---|---|---|
| 500 | voice | 10,000 | about US$0 (within free) | US$50 (Ship; Build's 5,000 is not enough) |
| 2,000 | video | 40,000 | about US$120 | about US$56 (Ship + ~50 GB extra data) |
| 20,000 | video | 400,000 | about US$1,560 before discounts | about US$500 (Scale plan) |

Plain reading: Daily is cheapest while calls are few and voice-only; LiveKit gets cheaper as video calls grow, but
its bill depends on data used, which we can only know from a test.

**Before saying yes:** a 2-week trial with the pilot group on the free tiers, measuring real minutes and data; a monthly
spending cap in the provider's dashboard; calls only between Friends or inside a business chat (so strangers can't
ring members). Building it in: my estimate is 2 to 3 weeks of work (join/leave screens, ringing, missed-call notes,
blocking), done after the pilot.

## 2. "Private chat" with end-to-end encryption

End-to-end encryption means only the two phones can read the messages: not FLAME PH, not the database, not the
hosting company. FLAME PH chat **does not have this today**: messages are protected in transit and by row level
security, but the server can read them. The app must not say "encrypted" until this is built and reviewed.

**What it would need**
1. **A proven library, never home-made cryptography.** Candidates:
   - *vodozemac* (the Matrix protocol's Olm/Megolm in Rust; independently audited by Least Authority in 2022, paid in
     part by Germany's gematik; Matrix published an analysis of newly reported issues in Feb 2026, so it must be kept
     up to date). Element Web uses Matrix's Rust crypto in the browser through WebAssembly.
   - *MLS* (the IETF standard RFC 9420) through *OpenMLS* (Rust, can be built for the browser).
   - *libsignal* is **not** a fit: its own page says "Use outside of Signal is unsupported", it ships no browser build,
     and its AGPL-3.0 licence would require publishing FLAME PH's code.
2. **An outside security review** of our use of it, before launch. The Open Source Technology Improvement Fund (OSTIF),
   which arranges such reviews, says first audits "could range anywhere from $30k to $200k". For a small, well-scoped
   1-to-1 Private chat I would budget the lower part of that range, but only a written quote counts.
3. **Building it** (my estimate): 6 to 10 weeks: keys made on each phone, a recovery key so a lost phone doesn't lose
   every message, more than one device per member, and the screens to explain all of it.

**What members would give up in a Private chat** (because the server can't read it): search, Translate, message text in
alerts, the shared Business inbox, and moderators reading a reported message (the reporter would have to forward it).
So Private chat should be an extra, for personal 1-to-1 chats only, not a replacement.

**Recommendation:** decide after the pilot shows whether members ask for it. If yes: pick vodozemac or OpenMLS, get two
written review quotes, then build only 1-to-1 Private chat.

## Sources
- Daily video pricing: https://www.daily.co/pricing/video-sdk/
- LiveKit pricing: https://livekit.com/pricing and cost method: https://kb.livekit.io/articles/3947254704-understanding-livekit-cloud-pricing
- vodozemac audit: https://matrix.org/blog/2022/05/16/independent-public-audit-of-vodozemac-a-native-rust-reference-implementation-of-matrix-end-to-end-encryption/
- vodozemac issues analysis (Feb 2026): https://matrix.org/blog/2026/02/analysis-of-reported-issues-in-vodozemac/
- OpenMLS: https://github.com/openmls/openmls
- libsignal: https://github.com/signalapp/libsignal
- OSTIF audit costs: https://ostif.org/get-an-audit/
