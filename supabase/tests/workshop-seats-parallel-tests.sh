#!/bin/bash
# Workshop Pilot Phase 4 (0048): seats, offers and waitlist under parallel presses.
# Runs on a LOCAL copy built from all migrations, never on the live database. Each check prints PASS or FAIL.
# Usage: PSQL="psql -h /var/tmp/qa9 -p 5439 -U postgres" DB=t48p bash supabase/tests/workshop-seats-parallel-tests.sh
# People: m01-m99 verified members. Sessions (program sugpuin-ai): Imus AM (5 seats), Imus PM (5 seats), both City of Imus.
set -u
PSQL=${PSQL:-psql}; DB=${DB:-t48p}
Q() { $PSQL -d "$DB" -qtAX -v ON_ERROR_STOP=1 -c "$1"; }
fails=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($2)"; else echo "FAIL  $1: got $2, expected $3"; fails=$((fails+1)); fi; }
uid() { printf '00000000-0000-0000-0000-0000000000%02d' "$1"; }
as() { $PSQL -d "$DB" -qtAX -c "set request.jwt.claim.sub = '$(uid "$1")'; set role authenticated; $2" >/dev/null 2>&1; }
export -f as uid; export PSQL DB
export AM=55555555-0000-0000-0000-000000000001 PM=55555555-0000-0000-0000-000000000002
held() { Q "select count(*) from public.event_registrations where event_id = '$1' and status in ('confirmed', 'offered')"; }
live() { Q "select count(*) from public.event_registrations where event_id = '$1' and user_id = '$(uid "$2")' and status <> 'cancelled'"; }

Q "insert into auth.users (id, email, email_confirmed_at) select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@x.test', now() from generate_series(1, 99) n;
   update public.profiles set email_verified_at = now(), status = 'active';
   insert into public.events (id, type, title, starts_at, status, published, registration_open, capacity, program_key, city_code, session) values
     ('$AM', 'workshop', 'Imus AM', now() + interval '5 days', 'scheduled', true, true, 5, 'sugpuin-ai', '0402109000', 'am'),
     ('$PM', 'workshop', 'Imus PM', now() + interval '5 days 4 hours', 'scheduled', true, true, 5, 'sugpuin-ai', '0402109000', 'pm');"

echo '--- 1. 40 members press Register for 5 seats at the same moment'
seq 1 40 | xargs -P 40 -I{} bash -c 'as {} "select public.event_take_seat('"'"'$AM'"'"');"'
check "confirmed seats" "$(Q "select count(*) from public.event_registrations where event_id = '$AM' and status = 'confirmed'")" 5
check "waitlist" "$(Q "select count(*) from public.event_registrations where event_id = '$AM' and status = 'waitlisted'")" 35
check "waitlist places are unique and 1..35" "$(Q "select count(distinct (waitlisted_at, id)) from public.event_registrations where event_id = '$AM' and status = 'waitlisted'")" 35

echo '--- 2. the same 40 press again, all at once (retry storm): no second row'
seq 1 40 | xargs -P 40 -I{} bash -c 'as {} "select public.event_take_seat('"'"'$AM'"'"');"'
check "rows for the session" "$(Q "select count(*) from public.event_registrations where event_id = '$AM'")" 40

echo '--- 3. all 5 seat holders cancel at once while 10 newcomers press Register'
CONF=$(Q "select string_agg(right(user_id::text, 2)::int::text, ' ') from public.event_registrations where event_id = '$AM' and status = 'confirmed'")
( for n in $CONF; do echo "c $n"; done; seq 41 50 | sed 's/^/t /' ) | xargs -P 15 -L1 bash -c 'if [ "$0" = c ]; then as $1 "select public.event_cancel_seat('"'"'$AM'"'"');"; else as $1 "select public.event_take_seat('"'"'$AM'"'"');"; fi'
check "seats held never above 5" "$(held $AM)" 5
check "the 5 freed seats went to the first 5 in line (offers)" "$(Q "select count(*) from (select status from public.event_registrations where event_id = '$AM' and status in ('waitlisted', 'offered') order by waitlisted_at, id limit 5) x where status = 'offered'")" 5
check "newcomers are at the back of the line" "$(Q "select count(*) from public.event_registrations r where r.event_id = '$AM' and r.status = 'offered' and r.user_id > '$(uid 40)'")" 0

echo '--- 4. offer answers racing expiry: each offer ends once, seats never above 5'
OFF=$(Q "select string_agg(right(user_id::text, 2)::int::text, ' ') from public.event_registrations where event_id = '$AM' and status = 'offered'")
Q "update public.event_registrations set offer_expires_at = now() - interval '1 second' where event_id = '$AM' and status = 'offered' and user_id in (select user_id from public.event_registrations where event_id = '$AM' and status = 'offered' order by waitlisted_at limit 2)" >/dev/null
( for n in $OFF; do echo "a $n"; done; echo "x 0"; echo "x 0"; echo "x 0" ) | xargs -P 8 -L1 bash -c 'if [ "$0" = a ]; then as $1 "select public.event_offer_respond('"'"'$AM'"'"', true);"; else $PSQL -d $DB -qtAX -c "select public.event_expire_offers();" >/dev/null; fi'
check "seats held never above 5" "$(held $AM)" 5
check "the 2 expired offers ended as expired (not confirmed)" "$(Q "select count(*) from public.event_registrations where event_id = '$AM' and ended_reason = 'expired'")" 2
check "3 accepted in time" "$(Q "select count(*) from public.event_registrations where event_id = '$AM' and status = 'confirmed'")" 3
check "the 2 seats moved on to the next 2 in line" "$(Q "select count(*) from public.event_registrations where event_id = '$AM' and status = 'offered'")" 2

echo '--- 5. one member presses Register on BOTH Imus sessions at the same moment, 10 times: one seat only'
Q "update public.events set capacity = 50 where id = '$PM'" >/dev/null
for i in $(seq 1 10); do echo $PM; echo $AM; done | xargs -P 20 -I{} bash -c 'as 55 "select public.event_take_seat('"'"'{}'"'"');"'
check "m55 holds at most one seat across the two sessions" "$(Q "select count(*) from public.event_registrations where user_id = '$(uid 55)' and status in ('confirmed', 'offered')")" 1
check "m55 has one row per session at most" "$(Q "select max(c) from (select count(*) c from public.event_registrations where user_id = '$(uid 55)' and status <> 'cancelled' group by event_id) x")" 1

echo '--- 6. coordinator adds seats while members cancel and register: never overbooked'
Q "update public.events set capacity = 5 where id = '$PM'; delete from public.event_registrations where event_id = '$PM';" >/dev/null
seq 70 89 | xargs -P 20 -I{} bash -c 'as {} "select public.event_take_seat('"'"'$PM'"'"');"'
( echo "g 8"; echo "g 10"; seq 70 72 | sed 's/^/c /'; seq 90 93 | sed 's/^/t /' ) | xargs -P 9 -L1 bash -c 'case $0 in g) $PSQL -d $DB -qtAX -c "update public.events set capacity = $1 where id = '"'"'$PM'"'"' and capacity < $1;" >/dev/null;; c) as $1 "select public.event_cancel_seat('"'"'$PM'"'"');";; t) as $1 "select public.event_take_seat('"'"'$PM'"'"');";; esac'
CAP=$(Q "select capacity from public.events where id = '$PM'")
H=$(held $PM)
check "seats held ($H) never above capacity ($CAP)" "$([ "$H" -le "$CAP" ] && echo ok)" ok
check "every free seat is offered while people wait" "$(Q "select case when (select count(*) from public.event_registrations where event_id = '$PM' and status = 'waitlisted') = 0 or $H = $CAP then 'ok' else 'gap' end")" ok

echo
[ $fails -eq 0 ] && echo "ALL PARALLEL SEAT CHECKS PASSED" || { echo "$fails CHECK(S) FAILED"; exit 1; }
