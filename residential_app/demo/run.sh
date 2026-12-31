#!/bin/bash
# Starts everything on this computer, to try it or to show it: an own database, the API and the website.
# The database is temporary and gone when you stop it with Ctrl+C. Nothing leaves this computer.
# Needs PostgreSQL 16, and `npm install` once in residential_backend and residential_frontend.
# DEMO_EMAIL and DEMO_PASSWORD in demo/.env.local give the manager a login. Git leaves that file out.
# Usage: ./run.sh            an empty compound with one manager
#        ./run.sh --sample   a made-up compound with a year of life in it
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$here/..
DEMO_EMAIL= DEMO_PASSWORD=
if [ -f "$here/.env.local" ]; then . "$here/.env.local"; fi
case "${1:-}" in ''|--sample) ;; *) sed -n '2,7p' "$0"; exit 1 ;; esac
# Homebrew doesn't put version 16 on the PATH
for dir in /opt/homebrew/opt/postgresql@16/bin /usr/local/opt/postgresql@16/bin; do [ -x "$dir/postgres" ] && PATH=$dir:$PATH; done
command -v postgres >/dev/null || { echo "PostgreSQL 16 is missing: brew install postgresql@16"; exit 1; }
for port in 3000 3001; do
  if lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then echo "Port $port is in use. Is this already running in another terminal? Stop it there with Ctrl+C first."; exit 1; fi
done
for old in /tmp/gatex-demo.*; do # left behind when the last one was killed
  [ -d "$old" ] || continue
  pg_ctl -D "$old/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$old"
done
tmp=$(mktemp -d /tmp/gatex-demo.XXXXXX)
unset PGSERVICE PGDATABASE PGPASSWORD PGOPTIONS PGHOSTADDR
export PGPORT=5499 PGHOST=127.0.0.1 PGUSER=owner LC_ALL=C
api= web=
clean() {
  set +e; trap '' INT TERM HUP # Ctrl+C reaches the servers too, so they may be gone already
  kill $api $web 2>/dev/null; wait 2>/dev/null
  pg_ctl -D "$tmp/data" -m immediate stop >/dev/null 2>&1
  rm -rf "$tmp"
}
trap clean EXIT
trap 'exit 0' INT TERM HUP

echo "Making the database…"
initdb -D "$tmp/data" -U owner -A trust -E UTF8 --no-sync >/dev/null
pg_ctl -D "$tmp/data" -l "$tmp/log" -w start -o "-p $PGPORT -k $tmp -c listen_addresses=127.0.0.1 -c fsync=off -c timezone=Africa/Cairo" >/dev/null || { cat "$tmp/log"; exit 1; }
createdb gatex
cat "$root"/database/schema/*.sql | psql -q -1 -v ON_ERROR_STOP=1 gatex >/dev/null
random() { openssl rand -hex 32; }
export JWT_KEY=$(random) ACTOR_KEY=$(random) CODE_KEY=$(random) PASSWORD_KEY=$(random) DIGITAL_ID_KEY=$(random)
psql -q gatex -c "INSERT INTO private.signing_key (secret) VALUES (decode('$ACTOR_KEY', 'hex'))"
if [ "${1:-}" = --sample ]; then
  psql -q -1 -v ON_ERROR_STOP=1 gatex < "$here/sample.sql" >/dev/null
  psql -At gatex -c "SELECT storage_key || ' ' || content_type FROM files" | node "$here/files.mjs" "$tmp/files"
  manager=mona@nakheel.example
else
  manager=manager@compound.example
  psql -q gatex -c "INSERT INTO compounds (name, status) VALUES ('My compound', 'live'); INSERT INTO staff (compound_id, kind, status, full_name, email, role_id) VALUES (1, 'office', 'active', 'Manager', '$manager', 1)"
fi

if [ -n "$DEMO_EMAIL" ]; then
  echo "UPDATE staff SET email = :'new' WHERE email = :'old'" | psql -q -v ON_ERROR_STOP=1 -v new="$DEMO_EMAIL" -v old="$manager" gatex
  manager=$DEMO_EMAIL
fi

# The manager's first link, like the one in an invitation
token=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')
link=http://localhost:3001/dashboard/password#$token
psql -q gatex -c "INSERT INTO staff_links (token_hash, staff_id, purpose, expires_at) SELECT sha256('$token'), id, 'invite', now() + interval '7 days' FROM staff WHERE id = 1"

for a in auth app dash jobs; do export "DB_$(echo $a | tr a-z A-Z)_URL=postgres://gatex_$a@127.0.0.1:$PGPORT/gatex"; done
export STORAGE_DIR=$tmp/files WEB_ORIGINS=http://localhost:3001 WEB_URL=http://localhost:3001 EMAIL_FROM="GateX <no-reply@example.com>"
export WHATSAPP_API_URL=http://127.0.0.1:9 WHATSAPP_PHONE_ID= WHATSAPP_TOKEN= WHATSAPP_TEMPLATE= RESEND_API_KEY= EXPO_ACCESS_TOKEN= EXPO_PROJECT= OLDEST_IOS_APP= OLDEST_ANDROID_APP=
(cd "$root/residential_backend" && exec node node_modules/next/dist/bin/next dev -p 3000) & api=$!
(cd "$root/residential_frontend" && exec node node_modules/vite/bin/vite.js) & web=$!
until curl -so /dev/null http://localhost:3000/v1/health && curl -so /dev/null http://localhost:3001; do kill -0 $api && kill -0 $web || exit 1; sleep 1; done 2>/dev/null
start="Open this once, to choose a password:"
if [ -n "$DEMO_PASSWORD" ]; then # uses the link for you, with the same rules for passwords
  TOKEN=$token DEMO_PASSWORD=$DEMO_PASSWORD node -e '
    fetch("http://localhost:3000/v1/dash/auth/password", { method: "POST", headers: { origin: "http://localhost:3001", "content-type": "application/json" }, body: JSON.stringify({ token: process.env.TOKEN, password: process.env.DEMO_PASSWORD }) })
      .then(async (r) => { if (!r.ok) throw new Error(await r.text()); }).catch((e) => { console.error("DEMO_PASSWORD was not accepted:", e.message); process.exit(1); })'
  link=http://localhost:3001/dashboard start="Sign in with the password in demo/.env.local:"
fi
cat <<TEXT

  $start
  $link

  Email: $manager
  Stop with Ctrl+C

TEXT
[ ! -t 1 ] || ! command -v open >/dev/null || open "$link" || true
wait $api $web
