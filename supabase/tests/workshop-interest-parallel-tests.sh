#!/bin/bash
# Workshop Pilot Phase 3: "I want to attend" under retries and parallel submissions.
# Runs on a LOCAL copy built from all migrations, never on the live database. Each check prints PASS or FAIL.
# Usage: PSQL="psql -h /var/tmp/qa9 -p 5439 -U postgres" DB=t47 bash supabase/tests/workshop-interest-parallel-tests.sh
# People: m01-m40 verified members. Cities: Imus 0402109000, Bacoor 0402103000, Dasmarinas 0402106000, General Trias
# 0402108000, Silang 0402118000 (Cavite), Calamba 0403405000 (Laguna), City of Manila 1380600000 (NCR),
# Angeles 0330100000 (Pampanga, nobody signs up).
set -u
PSQL=${PSQL:-psql}; DB=${DB:-t47}
Q() { $PSQL -d "$DB" -qtAX -v ON_ERROR_STOP=1 -c "$1"; }
fails=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($2)"; else echo "FAIL  $1: got $2, expected $3"; fails=$((fails+1)); fi; }
uid() { printf '00000000-0000-0000-0000-0000000000%02d' "$1"; }
# One member's call in its own connection, the way two phones or a double-tap reach the server at the same moment.
as() { $PSQL -d "$DB" -qtAX -c "set request.jwt.claim.sub = '$(uid "$1")'; set role authenticated; $2" >/dev/null 2>&1; }
export -f as uid; export PSQL DB
active() { Q "select count(*) from public.workshop_interest where withdrawn_at is null and $1"; }
public_count() { Q "select coalesce((select signups from public.workshop_counts() where city_code = '$1'), 0)"; }

Q "insert into auth.users (id, email, email_confirmed_at) select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@x.test', now() from generate_series(1, 40) n;
   update public.profiles set email_verified_at = now(), status = 'active';
   update public.settings set value = value || '{\"enabled\": true}' where key = 'workshop_pilot';"

echo '--- 1. retries: the same member presses "I want to attend" 20 times at once for the same city'
seq 20 | xargs -P 20 -I{} bash -c 'as 1 "select public.workshop_interest_save('"'"'0402109000'"'"', '"'"'am'"'"');"'
check "rows for member 1 in Imus" "$(Q "select count(*) from public.workshop_interest where user_id = '$(uid 1)'")" 1
check "public count for Imus" "$(public_count 0402109000)" 1

echo '--- 2. edits: AM, then PM with a date and venue, then Either, sent one after another and then all at once'
as 1 "select public.workshop_interest_save('0402109000', 'pm', current_date + 20, 'Imus City Hall');"
as 1 "select public.workshop_interest_save('0402109000', 'either');"
for p in am pm either am pm either; do echo $p; done | xargs -P 6 -I{} bash -c 'as 1 "select public.workshop_interest_save('"'"'0402109000'"'"', '"'"'{}'"'"');"'
check "rows for member 1 after edits" "$(Q "select count(*) from public.workshop_interest where user_id = '$(uid 1)'")" 1
check "public count for Imus after edits" "$(public_count 0402109000)" 1

echo '--- 3. 30 different members sign up for Imus at the same moment'
seq 2 31 | xargs -P 30 -I{} bash -c 'as {} "select public.workshop_interest_save('"'"'0402109000'"'"', '"'"'either'"'"');"'
check "public count for Imus" "$(public_count 0402109000)" 31
check "rows in Imus" "$(active "city_code = '0402109000'")" 31
check "automatic notices for Imus (crossing 25 at the same moment)" "$(Q "select count(*) from public.workshop_notices where city_code = '0402109000' and kind = 'auto'")" 1

echo '--- 4. the same 30 members press again, all at once (retry storm)'
seq 1 31 | xargs -P 31 -I{} bash -c 'as {} "select public.workshop_interest_save('"'"'0402109000'"'"', '"'"'pm'"'"');"'
check "public count for Imus after the retry storm" "$(public_count 0402109000)" 31
check "rows in Imus after the retry storm" "$(Q "select count(*) from public.workshop_interest where city_code = '0402109000'")" 31

echo '--- 5. withdrawals leave the count; signing up again reuses the same row'
before=$(Q "select id from public.workshop_interest where user_id = '$(uid 5)' and city_code = '0402109000'")
seq 5 | xargs -P 5 -I{} bash -c 'as 5 "select public.workshop_interest_withdraw('"'"'0402109000'"'"');"'
check "public count after member 5 withdraws (5 times at once)" "$(public_count 0402109000)" 30
as 5 "select public.workshop_interest_save('0402109000', 'am');"
check "public count after member 5 signs up again" "$(public_count 0402109000)" 31
check "member 5 kept the same row" "$(Q "select id from public.workshop_interest where user_id = '$(uid 5)' and city_code = '0402109000'")" "$before"
check "still one automatic notice for Imus" "$(Q "select count(*) from public.workshop_notices where city_code = '0402109000' and kind = 'auto'")" 1

echo '--- 6. sign up and withdraw racing each other end in one row, counted 0 or 1, never 2'
for i in $(seq 10); do echo save; echo withdraw; done | xargs -P 20 -I{} bash -c 'if [ {} = save ]; then as 32 "select public.workshop_interest_save('"'"'0403405000'"'"', '"'"'am'"'"');"; else as 32 "select public.workshop_interest_withdraw('"'"'0403405000'"'"');"; fi'
check "rows for member 32 in Calamba" "$(Q "select count(*) from public.workshop_interest where user_id = '$(uid 32)' and city_code = '0403405000'")" 1
c=$(public_count 0403405000); [ "$c" -le 1 ] && c=ok; check "public count for Calamba is 0 or 1" "$c" ok

echo '--- 7. the 3-city limit holds when members send 5 new cities at once (6 members, 30 saves at the same moment)'
for m in 33 35 36 37 38 39; do as $m "select public.workshop_interest_save('0402109000', 'am');"; done
for m in 33 35 36 37 38 39; do printf "$m %s\n" 0402103000 0402106000 0402108000 0402118000 1380600000; done \
  | xargs -P 30 -L 1 bash -c 'as $0 "select public.workshop_interest_save('"'"'$1'"'"', '"'"'am'"'"');"'
check "most active cities held by any one member" "$(Q "select max(n) from (select count(*) n from public.workshop_interest where withdrawn_at is null group by user_id) x")" 3

echo '--- 8. nobody else can change the count'
as 34 "select public.workshop_interest_withdraw('0402109000');"   # member 34 never signed up for Imus
check "another member's withdraw leaves Imus alone" "$(public_count 0402109000)" 37
$PSQL -d "$DB" -qtAX -c "set role anon; select public.workshop_interest_save('0402109000', 'am');" >/dev/null 2>&1; check "visitor cannot save (refused)" "$?" 1
$PSQL -d "$DB" -qtAX -c "set request.jwt.claim.sub = '$(uid 34)'; set role authenticated; update public.workshop_interest set withdrawn_at = now();" >/dev/null 2>&1; check "member cannot edit the table directly (refused)" "$?" 1
$PSQL -d "$DB" -qtAX -c "set request.jwt.claim.sub = '$(uid 34)'; set role authenticated; delete from public.workshop_interest;" >/dev/null 2>&1; check "member cannot delete rows directly (refused)" "$?" 1
Q "update public.profiles set status = 'suspended' where id = '$(uid 2)'"
check "a suspended account drops out of the public count" "$(public_count 0402109000)" 36
Q "update public.profiles set email_verified_at = null where id = '$(uid 3)'; update auth.users set email_confirmed_at = null where id = '$(uid 3)'"
check "an unconfirmed email drops out of the public count" "$(public_count 0402109000)" 35
check "a city nobody chose shows no row (the page shows 0)" "$(Q "select count(*) from public.workshop_counts() where city_code = '0330100000'")" 0

if [ $fails -eq 0 ]; then echo "ALL PARALLEL CHECKS PASSED"; else echo "$fails CHECK(S) FAILED"; exit 1; fi
