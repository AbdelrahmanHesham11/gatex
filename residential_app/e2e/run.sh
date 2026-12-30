#!/bin/bash
# Tests everything together, as people use it: the real website, the screens of the real app, the real API and a real database.
# Two kinds of browsers do it, one as an employee and one as a resident. Everything is temporary and removed at the end.
# Needs PostgreSQL 16 and Google Chrome on this computer, and `npm install` in this folder and in the other three.
# Usage: npm test   (LOOK=1 npm test shows the browsers. When a test fails, its screen is in the folder pictures.)
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$here/..
export BUILDS=$(mktemp -d /tmp/gatex-e2e.XXXXXX)
trap 'rm -rf "$BUILDS"' EXIT
rm -rf "$here/pictures"

website() {
  cd "$root/residential_frontend"
  VITE_API_URL=https://api.gatex.test VITE_SUPPORT_EMAIL=help@gatex.test npx vite build --outDir "$BUILDS/website" --emptyOutDir
}
app() { # in a copy, so the app's own project doesn't change
  app=$root/residential_react_native; copy=$BUILDS/app
  mkdir "$copy"
  cp -R "$app/src" "$app/assets" "$app/tsconfig.json" "$here"/app/* "$copy/"
  ln -s "$(cd "$app" && pwd)/node_modules" "$copy/node_modules"
  # The browser shows the iPhone's tab bar, which is the app's own. Android's belongs to the phone.
  sed -i.bak 's/^export default ios ? AppleTabs : MaterialTabs;$/export default AppleTabs;/' "$copy/src/app/(tabs)/_layout.tsx"
  rm "$copy/src/app/(tabs)/_layout.tsx.bak"
  grep -q '^export default AppleTabs;$' "$copy/src/app/(tabs)/_layout.tsx"
  node -e '
    const fs = require("fs"), [from, to] = process.argv.slice(1), c = JSON.parse(fs.readFileSync(from));
    Object.assign(c.expo, { platforms: ["web"], web: { bundler: "metro", output: "single" }, extra: undefined, owner: undefined });
    fs.writeFileSync(to + "/app.json", JSON.stringify(c));
    const p = JSON.parse(fs.readFileSync(from.replace(/app\.json$/, "package.json")));
    fs.writeFileSync(to + "/package.json", JSON.stringify({ ...p, main: "start.ts" }));' "$app/app.json" "$copy"
  cd "$copy"
  CI=1 EXPO_NO_TELEMETRY=1 EXPO_NO_DEPENDENCY_VALIDATION=1 EXPO_PUBLIC_API_URL=https://api.gatex.test EXPO_PUBLIC_WEB_URL=https://gatex.test npx expo export --platform web --output-dir out
}
website > "$BUILDS/website.log" 2>&1 & one=$!
app > "$BUILDS/app.log" 2>&1 & two=$!
wait $one || { cat "$BUILDS/website.log"; exit 1; }
wait $two || { cat "$BUILDS/app.log"; exit 1; }
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=gatex.test -keyout "$BUILDS/key.pem" -out "$BUILDS/cert.pem" 2>/dev/null

# The API's own test script starts the temporary database and the API, then runs these tests instead of its own
TESTS="$here/journeys.test.ts" "$root/residential_backend/tests/run.sh"
