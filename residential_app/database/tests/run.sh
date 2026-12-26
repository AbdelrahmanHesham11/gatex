#!/bin/bash
# Tests the schema on its own temporary PostgreSQL server, then removes it. It never connects to another database.
# Needs PostgreSQL 16 on this computer (initdb, pg_ctl, psql, pgbench). Usage: residential_app/database/tests/run.sh
set -u
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d /tmp/gatex-test.XXXXXX) || exit 1
unset PGSERVICE PGDATABASE PGPASSWORD PGOPTIONS PGHOSTADDR
export LC_ALL=C PGHOST=$tmp PGPORT=5432 PGUSER=owner
trap 'pg_ctl -D "$tmp/data" -m immediate stop >/dev/null 2>&1; rm -rf "$tmp"' EXIT
initdb -D "$tmp/data" -U owner -A trust -E UTF8 --no-sync >/dev/null || exit 1
pg_ctl -D "$tmp/data" -l "$tmp/log" -w start \
  -o "-k $tmp -c listen_addresses='' -c fsync=off -c max_connections=120 -c timezone=Africa/Cairo -c log_min_messages=fatal" >/dev/null || { cat "$tmp/log"; exit 1; }

createdb base
cat "$here"/../schema/*.sql | psql -q -1 -v ON_ERROR_STOP=1 base >/dev/null || { echo "The schema doesn't load"; exit 1; }
{ cat "$here/helpers.sql" "$here/world.sql"; } | psql -q -v ON_ERROR_STOP=1 base >/dev/null || { echo "The test data doesn't load"; exit 1; }
for db in attacks rules injection races; do createdb -T base $db; done

sign() {   # sign user:1 [expired|forged]
  [ "$1" = - ] && return
  [ "${2:-}" = forged ] && { echo "$1:9999999999:deadbeef"; return; }
  psql -qAt base -c "select v||':'||encode(hmac(convert_to(v,'UTF8'),secret,'sha256'),'hex') from (select '$1:'||(extract(epoch from now())::bigint+$([ "${2:-}" = expired ] && echo -5 || echo 600)) v) q, private.signing_key"
}
sections() {   # runs each "-- AS account person" part of a file as that person
  awk -v d="$tmp" -v n="$2" '/^-- AS /{i++; f=sprintf("%s/%s.%02d",d,n,i)} f{print > f}' "$1"
  for f in "$tmp/$2".[0-9]*; do
    read -r _ _ account who how < "$f"
    PGOPTIONS="-c app.actor=$(sign "$who" ${how:-})" psql -qAt -U "$account" attacks -f "$f" 2>&1
  done
}
sections "$here/attacks.sql" attack      > "$tmp/1.out" &
sections "$here/normal_use.sql" normal   > "$tmp/2.out" &
psql -qAt rules -f "$here/rules.sql"     > "$tmp/3.out" 2>&1 &
psql -qAt injection -f "$here/injection.sql" 2>&1 | sed -E 's/.*NOTICE:  (.*)/PASS blocked  \1/; s/.*ERROR:  /FAIL /' > "$tmp/4.out" &
wait $(jobs -p | tail -4)

# Many people at the same moment
q() { psql -qAt races -c "$1"; }
ok() { [ "$2" = "$3" ] && echo "PASS true     $1" || echo "FAIL not true  $1 (expected $3, got $2)"; }
{
  q "insert into otp_codes(channel,destination,purpose,code_hash,expires_at) values('sms','+201000000001','sign_in','\\x99',now()+interval '5 min')"
  echo "select verify_otp('+201000000001','sign_in','\\x01');" > "$tmp/otp.sql"
  echo "select start_password_check('ma@x.y','9.9.9.9');" > "$tmp/pw.sql"
  echo "do \$\$begin insert into guest_passes(share_code,compound_id,unit_id,created_by,guest_name,visit_date) values(gen_random_uuid(),1,1,1,'Guest',current_date+5); exception when raise_exception then null; end\$\$;" > "$tmp/pass.sql"
  echo "do \$\$begin perform scan_guest_pass('codecodecodecodecode2',1,4); end\$\$;" > "$tmp/scan.sql"
  printf '%s\n' '\set s random(1,40)' '\set r random(1,5)' "update staff set role_id=:r where email='s'||:s||'@x.y';" > "$tmp/ra.sql"
  printf '%s\n' '\set r random(1,5)' '\set p random(2,6)' '\set l random(1,2)' "insert into role_permissions values(:r,(enum_range(null::dash_page))[:p],:l) on conflict(role_id,page) do update set level=excluded.level;" > "$tmp/rb.sql"
  printf '%s\n' '\set r random(1,5)' '\set p random(2,6)' "delete from role_permissions where role_id=:r and page=(enum_range(null::dash_page))[:p];" > "$tmp/rc.sql"
  q "insert into staff(compound_id,kind,full_name,email,role_id) select 1,'office','S'||g,'s'||g||'@x.y',1 from generate_series(1,40) g"
  b() { pgbench -n "$@" races >/dev/null 2>&1; }
  b -U gatex_auth -c 40 -j 4 -t 25 -f "$tmp/otp.sql"
  ok "1,000 code guesses at once get 5 tries" "$(q "select attempts from otp_codes")" 5
  ok "the right code no longer works after that" "$(q "select verify_otp('+201000000001','sign_in','\\x99')")" f
  b -U gatex_auth -c 30 -j 4 -t 2 -f "$tmp/pw.sql"
  ok "password tries are all counted" "$(q "select failed from password_failures where scope like '%|%'")" 60
  ok "and that email is paused" "$(q "select start_password_check('ma@x.y','9.9.9.9')")" f
  b -c 25 -j 4 -t 2 -f "$tmp/pass.sql"
  ok "50 passes at once, limit 10" "$(q "select count(*) from guest_passes where visit_date=current_date+5")" 10
  b -c 20 -j 4 -t 1 -f "$tmp/scan.sql"
  ok "20 scans at once let one guest in" "$(q "select count(*) filter (where accepted)||'/'||count(*) from gate_entries")" 1/20
  b -c 12 -j 4 -T 4 -f "$tmp/ra.sql@4" -f "$tmp/rb.sql" -f "$tmp/rc.sql"
  ok "employees always match their role" "$(q "select count(*) from staff s where role_id is not null and exists((select page,level from staff_permissions where staff_id=s.id except select page,level from role_permissions where role_id=s.role_id) union all (select page,level from role_permissions where role_id=s.role_id except select page,level from staff_permissions where staff_id=s.id))")" 0
  PGOPTIONS="-c client_min_messages=warning" psql -qAt -U gatex_jobs races -c "select run_hourly_jobs()" -c "select publish_due_posts()" -c "call run_daily_jobs()" > "$tmp/jobs" 2>&1
  ok "timed jobs run without errors" "$(grep -ciE 'error|warning' "$tmp/jobs")" 0
} > "$tmp/5.out" 2>&1

for n in 1:Attacks 2:"Normal use" 3:Rules 4:Injection 5:"Same moment"; do
  f=$tmp/${n%%:*}.out
  printf '%-12s %3s passed, %s failed\n' "${n#*:}" "$(grep -c '^PASS' "$f")" "$(grep -c '^FAIL\|ERROR' "$f")"
done
[ "${1:-}" = -v ] && cat "$tmp"/[1-5].out
if grep -hE '^FAIL|ERROR|FATAL' "$tmp"/[1-5].out; then exit 1; fi
for n in 1 2 3 4 5; do grep -q '^PASS' "$tmp/$n.out" || { echo "Part $n ran no tests"; exit 1; }; done
echo "All passed"
