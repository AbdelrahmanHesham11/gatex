#!/bin/bash
# Builds the API and tests it for real: its own temporary PostgreSQL, a pretend WhatsApp, made-up keys. Everything is removed at the end.
# Needs PostgreSQL 16 on this computer. Usage: npm test   (or: npm test -- cloudflare, to run it inside Cloudflare's own runtime)
set -eu
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/.."
sql=$here/../../database
tmp=$(mktemp -d /tmp/gatex-api.XXXXXX)
unset PGSERVICE PGDATABASE PGPASSWORD PGOPTIONS PGHOSTADDR
port=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
export PGPORT=$port PGHOST=127.0.0.1 PGUSER=owner LC_ALL=C
server=
trap '[ -n "$server" ] && kill $server 2>/dev/null; pg_ctl -D "$tmp/data" -m immediate stop >/dev/null 2>&1; rm -rf "$tmp"; rm -f .dev.vars.test wrangler.test.jsonc' EXIT
initdb -D "$tmp/data" -U owner -A trust -E UTF8 --no-sync >/dev/null
pg_ctl -D "$tmp/data" -l "$tmp/log" -w start -o "-p $port -k $tmp -c listen_addresses=127.0.0.1 -c fsync=off -c timezone=Africa/Cairo" >/dev/null
createdb gatex
cat "$sql"/schema/*.sql | psql -q -1 -v ON_ERROR_STOP=1 gatex >/dev/null
psql -q -v ON_ERROR_STOP=1 gatex < "$sql/tests/world.sql" >/dev/null

random() { openssl rand -hex 32; }
export JWT_KEY=$(random) ACTOR_KEY=$(random) CODE_KEY=$(random) PASSWORD_KEY=$(random) DIGITAL_ID_KEY=$(random)
psql -q gatex -c "UPDATE private.signing_key SET secret = decode('$ACTOR_KEY', 'hex')"
export DB_AUTH_URL="postgres://gatex_auth@127.0.0.1:$port/gatex" DB_APP_URL="postgres://gatex_app@127.0.0.1:$port/gatex" DB_DASH_URL="postgres://gatex_dash@127.0.0.1:$port/gatex" DB_JOBS_URL="postgres://gatex_jobs@127.0.0.1:$port/gatex"
export TEST_DB_URL="postgres://owner@127.0.0.1:$port/gatex" STORAGE_DIR="$tmp/files"
export WEB_ORIGINS=https://gatex.test WEB_URL=https://gatex.test
free() { node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'; }
export WHATSAPP_PORT=$(free) API_PORT=$(free) EXPO_PORT=$(free) RESEND_PORT=$(free)
export RESEND_API_URL="http://127.0.0.1:$RESEND_PORT" RESEND_API_KEY=resend-test EMAIL_FROM="GateX <no-reply@gatex.test>"
export EXPO_ACCESS_TOKEN=expo-test EXPO_PROJECT=@gatex/resident EXPO_PUSH_URL="http://127.0.0.1:$EXPO_PORT" PUSH_ROUNDS=1
export WHATSAPP_API_URL="http://127.0.0.1:$WHATSAPP_PORT" WHATSAPP_PHONE_ID=1 WHATSAPP_TOKEN=test WHATSAPP_TEMPLATE=sign_in_code
export OLDEST_IOS_APP=1.10.0 OLDEST_ANDROID_APP=typo
export API_LOG=$tmp/api.log API_URL=http://127.0.0.1:$API_PORT

if [ "${1:-}" = cloudflare ]; then
  export ON_CLOUDFLARE=1
  npx opennextjs-cloudflare build > "$tmp/build.log" 2>&1 || { tail -40 "$tmp/build.log"; exit 1; }
  node -e '
    const fs=require("fs"), e=process.env;
    const c=JSON.parse(fs.readFileSync("wrangler.jsonc","utf8").replace(/^\s*\/\/.*$/gm,""));
    delete c.routes; delete c.placement;
    c.hyperdrive=[["DB_AUTH",e.DB_AUTH_URL],["DB_APP",e.DB_APP_URL],["DB_DASH",e.DB_DASH_URL],["DB_JOBS",e.DB_JOBS_URL]].map(([binding,u])=>({binding,id:binding,localConnectionString:u.replace("@",":x@")}));
    c.vars={}; for (const k of ["JWT_KEY","ACTOR_KEY","CODE_KEY","PASSWORD_KEY","DIGITAL_ID_KEY","WEB_ORIGINS","WEB_URL","WHATSAPP_API_URL","WHATSAPP_PHONE_ID","WHATSAPP_TOKEN","WHATSAPP_TEMPLATE","EXPO_ACCESS_TOKEN","EXPO_PROJECT","EXPO_PUSH_URL","PUSH_ROUNDS","RESEND_API_URL","RESEND_API_KEY","EMAIL_FROM","OLDEST_IOS_APP","OLDEST_ANDROID_APP"]) c.vars[k]=e[k];
    fs.writeFileSync("wrangler.test.jsonc",JSON.stringify(c));'
  npx wrangler dev -c wrangler.test.jsonc --port "$API_PORT" --ip 127.0.0.1 --persist-to "$tmp/state" > "$API_LOG" 2>&1 &
else
  npx next build > "$tmp/build.log" 2>&1 || { tail -40 "$tmp/build.log"; exit 1; }
  node node_modules/next/dist/bin/next start -p "$API_PORT" -H 127.0.0.1 > "$API_LOG" 2>&1 &
fi
server=$!
for _ in $(seq 60); do curl -fs "$API_URL/v1/health" >/dev/null && break; sleep 0.5; done
curl -fs "$API_URL/v1/health" >/dev/null || { cat "$API_LOG"; exit 1; }
node --test --test-concurrency=1 --test-reporter=spec ${TESTS:-tests/api.test.ts tests/push.test.ts tests/dash.test.ts tests/edges.test.ts} || { grep -v '"path"' "$API_LOG" | tail -30; exit 1; }
