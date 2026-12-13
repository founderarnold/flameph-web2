#!/bin/bash
# Workshop Pilot Phase 5 (0049): kiosks under parallel final approvals. LOCAL copy only, never the live database.
# Usage: PSQL="psql -h /var/tmp/qa9 -p 5439 -U postgres" DB=t49p bash supabase/tests/sponsor-kiosk-parallel-tests.sh
# 30 confirmed-ready kiosk sponsors for one event with 3 venue-approved booths; two admins press Confirm for all at once.
set -u
PSQL=${PSQL:-psql}; DB=${DB:-t49p}
Q() { $PSQL -d "$DB" -qtAX -v ON_ERROR_STOP=1 -c "$1"; }
fails=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($2)"; else echo "FAIL  $1: got $2, expected $3"; fails=$((fails+1)); fi; }
export EV=66666666-0000-0000-0000-000000000001 A1=00000000-0000-0000-0000-0000000000a1 A2=00000000-0000-0000-0000-0000000000a2
Q "insert into auth.users (id, email, email_confirmed_at) select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@x.test', now() from generate_series(1, 30) n;
   insert into auth.users (id, email, email_confirmed_at) values ('$A1', 'a1@x.test', now()), ('$A2', 'a2@x.test', now());
   update public.profiles set email_verified_at = now(), status = 'active';
   insert into public.roles (user_id, role) values ('$A1', 'admin'), ('$A2', 'admin');
   update public.settings set value = value || '{\"sponsor_onboarding\": true, \"kiosks\": true}' where key = 'sponsor_pilot';
   insert into public.events (id, type, title, starts_at, status, published, city_code) values ('$EV', 'expo', 'Expo', now() + interval '9 days', 'scheduled', true, '0402109000');
   insert into public.businesses (id, owner_id, name, slug, city, province, published, publication_status, lifecycle_status, risk_level)
   select ('22222222-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
     'Shop ' || n, 'shop-' || n, 'Imus', 'Cavite', true, 'published', 'approved', 'low' from generate_series(1, 30) n;
   insert into public.event_kiosks (event_id, label, venue_approved) values ('$EV', 'Booth 1', true), ('$EV', 'Booth 2', true), ('$EV', 'Booth 3', true), ('$EV', 'Booth 4', false);" >/dev/null
# Each member applies, gets an offer with a kiosk and accepts it (one after another; the race is the final approval).
for n in $(seq 1 30); do
  u=$(printf '00000000-0000-0000-0000-0000000000%02d' $n); b=$(printf '22222222-0000-0000-0000-0000000000%02d' $n)
  Q "set request.jwt.claim.sub = '$u'; set role authenticated; select public.sponsor_apply(gen_random_uuid(), '$b', 'kiosk_demo', 'cash', 'Owner $n', '$EV', null, null, null, null, true);" >/dev/null
  app=$(Q "select id from public.sponsor_applications where applicant_id = '$u'")
  Q "set request.jwt.claim.sub = '$A1'; set role authenticated; select public.sponsor_set_status('$app', 'under_review'); select public.sponsor_send_offer('$app', 'kiosk_demo', 'Moved once', 'Refund if cancelled', 100000, null, '[]', true);" >/dev/null
  off=$(Q "select id || ' ' || terms_hash from public.sponsor_offers where application_id = '$app'")
  Q "set request.jwt.claim.sub = '$u'; set role authenticated; select public.sponsor_answer_offer('${off%% *}', '${off##* }', true);" >/dev/null
done
check "30 sponsors accepted their offer, none confirmed yet" "$(Q "select count(*) from public.sponsor_offers where accepted_at is not null")" 30
check "applying and accepting gave no kiosk" "$(Q "select count(*) from public.event_kiosks where application_id is not null")" 0

echo '--- two admins press Confirm on all 30 at the same moment (60 presses)'
Q "select id from public.sponsor_applications" | sed "s/^/$A1 /; p; s/^$A1/$A2/" | xargs -P 60 -L1 bash -c '$PSQL -d $DB -qtAX -c "set request.jwt.claim.sub = '"'"'$0'"'"'; set role authenticated; select public.sponsor_confirm('"'"'$1'"'"');" >/dev/null 2>&1'
check "exactly 3 sponsors confirmed (3 venue-approved booths)" "$(Q "select count(*) from public.sponsor_applications where status = 'confirmed'")" 3
check "3 booths given" "$(Q "select count(*) from public.event_kiosks where application_id is not null")" 3
check "each booth to a different sponsor" "$(Q "select count(distinct application_id) from public.event_kiosks where application_id is not null")" 3
check "the booth the venue has not approved stays free" "$(Q "select count(*) from public.event_kiosks where label = 'Booth 4' and application_id is null")" 1
check "every confirmed sponsor holds exactly one booth" "$(Q "select count(*) from public.sponsor_applications a where a.status = 'confirmed' and (select count(*) from public.event_kiosks k where k.application_id = a.id) <> 1")" 0
check "one 'confirmed' history line per confirmed sponsor (no double confirm)" "$(Q "select count(*) from public.sponsor_status_history where to_status = 'confirmed'")" 3
check "the other 27 are still waiting (Offer sent)" "$(Q "select count(*) from public.sponsor_applications where status = 'offer_sent'")" 27
echo; if [ $fails -eq 0 ]; then echo "ALL KIOSK PARALLEL TESTS PASSED"; else echo "$fails FAILED"; exit 1; fi
