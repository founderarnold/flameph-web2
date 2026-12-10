# Workshop Pilot Phase 2: switches and database plan (sponsors, kiosks, ad placements)

Status: **proposed, not applied to the live database.** Applying 0046 to production needs the owner's separate written GO.

## 1. Switches (all OFF)

| Switch | Where it is stored | Who turns it on | What it guards |
|---|---|---|---|
| Attendee pilot | `settings.workshop_pilot.enabled` (0045, unchanged) | Admin > Settings | I want to attend, area counts, seats, waitlist |
| Sponsor onboarding | `settings.sponsor_pilot.sponsor_onboarding` | admin | apply for an event, or "notify me when an event opens in my area"; sponsor numbers on an event |
| Kiosks | `sponsor_pilot.kiosks` | admin | coordinators adding venue-approved booths; free-kiosk count |
| Campaign builder | `sponsor_pilot.campaigns` | admin | sponsors / advertisers saving ad cards |
| Reports | `sponsor_pilot.reports` | admin | owners reading their own views / clicks / scans |
| Public feed | `sponsor_pilot.public_feed` | admin | later step (approved cards for other FLAME PH sites) |
| Placement: homepage spotlight | `sponsor_pilot.placements.home_sponsor_spotlight` | admin | stage 1 |
| Placement: event Meet the Sponsors | `placements.event_meet_sponsors` | admin | stage 1 |
| Placement: chapter / locality pages | `placements.chapter_locality` | admin | stage 1 |
| Placement: Workshops and Events & Expos lists | `placements.events_list_block` | admin | stage 2 |
| Placement: Business Directory slot | `placements.directory_slot` | admin | stage 2, only if approved |

The database checks the same switches (`sponsor_flag()`), so nothing can be shown, accepted or counted while a switch is off,
even if a page forgets to check. The app reads them with `sponsorFlags()` in `src/lib/sponsor-flags.ts`; only a real `true`
turns a switch on.

Not touched: the existing FLAME Ads house-ad slots (`FlameAdSlot`, served by the separate api.ads.flameph.org service and
controlled by `NEXT_PUBLIC_FLAME_ADS_ENABLED`). They keep working exactly as today.

## 2. Reuse, extend, new

| Need in the prompt | Decision | Object |
|---|---|---|
| Program / locality interest | REUSE (0045) | `workshop_interest`, `workshop_counts()` |
| Session and seats | REUSE (0045) | `events` (+program_key, city_code, session), `event_registrations` (+status, waitlist) |
| Localities | REUSE | `ph_cities` / `ph_provinces` / `ph_regions` (PSGC). NCR matches by city or region |
| Roles | REUSE | admin / super_admin (final approval), chapter_leader (own chapter's cities via `workshop_covers()`) |
| Public business records | REUSE | `businesses` (only fields already public on a published listing) |
| Sponsor application / offers | NEW | `sponsor_applications`, `sponsor_offers`, `sponsor_status_history` |
| Kiosk inventory | NEW | `event_kiosks` |
| Campaigns / placements | NEW | `ad_campaigns`, `ad_campaign_placements` |
| Aggregate metrics | NEW | `ad_metrics_daily` (+ `ad_metric_seen` short-lived duplicate guard) |

## 3. Safety rules built in

- Every new table: row level security on, closed to visitors. Members read only their own rows; every write goes through checked functions.
- Visitors get only `ad_cards()` (approved card fields: label, headline, text, button, link, picture, business name / slug / city / province, kiosk number and map) and `event_sponsor_numbers()` (counts). Never names, phones, emails or registrations.
- Contacts on an application are seen only by the applicant, coordinators in scope and admins (`sponsor_queue()`).
- Chapter leaders act only in their own cities; final sponsor approval and campaign approval are admin-only.
- Retries are safe: a `request_key` per form returns the same application or campaign (tested with 6 presses at once: 1 row).
- One open application per business and event (and per business and area); one open offer per application.
- Kiosks: never given on application; given only at confirmation, one at a time (tested: two confirmations at once for one kiosk, one wins, the other gets `no_kiosk_free`).
- Sponsors accept one exact offer version (terms fingerprint must match).
- Paid ads can never carry sponsor status (table rule) and never show in Meet the Sponsors.
- Approval checks: business is publicly listed, picture is one of its own public pictures, link goes to a FLAME PH ecosystem site or the business's own listed site / page.
- A card disappears at once when its business is unpublished, its dates pass, its sponsor is cancelled, or the placement switch is off.
- Counting is server-only; the same fingerprint counts once; no IP, user id or device is stored; fingerprints are purged after 2 days.

## 4. Migration order

1. (Already live) 0045_workshop_pilot.sql.
2. Backup of the live database (same method as before: schema + data dump with SHA-256 fingerprints, on the owner's PC).
3. Restore check: load the backup into a scratch local database and compare table row counts with the live counts (see 6).
4. Apply `0046_sponsor_campaigns.sql` in one transaction (`begin` ... `commit`).
5. Live checks (read-only): switch row present and all off; 8 new tables with RLS; visitor cannot read them; `ad_cards()` returns nothing.
6. Merge the PR (code works before and after 0046: nothing reads the new objects yet; switches are off).

Apply 0046 **before** merging any later PR that calls the new functions.

## 5. Impact and locks

- Adds 8 tables, 23 functions, 1 settings row. Changes no existing table, column, rule or row.
- Measured on a local copy: whole migration runs in about 0.1 s.
- Locks on existing tables, held only for that moment: `businesses`, `events`, `ph_cities`, `ph_regions`, `auth.users` take a SHARE ROW EXCLUSIVE lock (from the new foreign keys): reads continue, writes to those tables wait for well under a second. `settings` gets one row insert. Run at a quiet hour anyway.
- Storage: empty tables; no backfill.

## 6. Backup and restore verification

- Before: full schema + data backup, recorded with SHA-256 fingerprints and live row counts of `businesses`, `events`, `event_registrations`, `workshop_interest`, `settings`.
- Verify the backup restores: load into a local scratch database, compare the same row counts, then delete the scratch copy.
- After: the same row counts must be unchanged (0046 adds rows nowhere except one settings row).

## 7. Rollback

1. Normal rollback = switches off (Admin, or step 1 of `supabase/rollback/0046_sponsor_campaigns_undo.sql`). Every captured row is kept for reconciliation.
2. Pause campaigns (`ad_campaign_review(..., 'pause')`) if needed; redeploy the last known-good build if a page misbehaves.
3. Full removal only if 0046 must go before anyone used it: step 2 of the undo file refuses to drop anything while any new table holds a row. Tested: apply + undo gives a schema identical to before; re-applying afterwards works.

## 8. Test evidence (local copy built from migrations 0001-0046; never the live database)

- `supabase/tests/0046-database-tests.sql`: 89 checks pass.
- 0033, 0034, 0035, 0036, 0037 and 0045 tests still pass with 0046. 0038 fails the same way without 0046 (date check that depends on the hour; known, not ours).
- 0046 re-runs cleanly (safe if applied twice).
- `tests/sponsor-flags.test.mjs` (8) plus the full app suite: 508 pass, 4 skipped, 0 fail. Type check clean, production build OK.
