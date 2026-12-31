# GateX resident API

Used by the resident app, the compound dashboard and the public pages (guest passes). Next.js route handlers, PostgreSQL (the schema is in `../database`), made to run on Cloudflare.

## Start it on your computer

```bash
createdb gatex
cat ../database/schema/*.sql | psql -1 -v ON_ERROR_STOP=1 gatex
cp .env.example .env.development.local        # fill in the five keys
psql gatex -c "INSERT INTO private.signing_key (secret) VALUES (decode('<ACTOR_KEY>', 'hex'))"
npm install && npm run dev
```

Sign-in codes are printed in the terminal until `WHATSAPP_TOKEN` is set.

Timed jobs don't run by themselves on your computer: `npm run jobs minute` (or `hour`, or `day`).

## Test it

```bash
npm test                  # real server, temporary database, pretend WhatsApp and Expo
npm test -- cloudflare    # the same inside Cloudflare's own runtime
npm run typecheck
```

`../e2e` tests this API together with the website and the app.

## How a request is checked

1. A browser may only call from an address in `WEB_ORIGINS`.
2. Too many calls from one network are refused, and so is an app older than `OLDEST_IOS_APP` or `OLDEST_ANDROID_APP`.
3. **Who is it?** Apps send `Authorization: Bearer <token>`, the website sends its cookie. No valid one: 401, and nothing else is read.
4. Too many calls from one person are refused.
5. The input must fit exactly. Unknown fields are refused.
6. The work runs in one transaction, signed as that person. The database itself hides everyone else's rows.

Every change may carry an `Idempotency-Key` (a new uuid). The answer is saved in the same transaction and given back when the same request comes again, so a lost answer never pays or books twice. The app and the website do this by themselves.

## Add an endpoint

Use `endpoint(...)` from `lib/api.ts`: it does all six steps. `signedIn(...)` is for work that isn't one transaction.
`publicEndpoint(...)` needs no sign-in: `tests/api.test.ts` holds the list of these and fails when one is added.
Start with `homeOf(db, user.id, unitId)` when it is about an apartment. Put values in the array, never in the SQL text.

## For the app

- New account or forgotten password: `POST /v1/auth/code`, then `POST /v1/auth/register` with the code, the password and `reset`: `false` for a new account, `true` for a forgotten password. A 409 `account_exists` means: send them to log in. After that, `POST /v1/auth/sign-in` with the number and the password. Both with `"client": "app"`. Keep `refresh_token` in Keychain/Keystore, never in AsyncStorage.
- The access token lasts 15 minutes, and stops at once when the phone is signed out. On a 401 call `POST /v1/auth/refresh` and save the **new** refresh token. If the answer got lost, send the same token again, also much later: you get the same new one. Once a new access token was used, its old refresh token is refused, and using that after 10 minutes signs the phone out.
- Send `X-GateX-App: ios/1.4.0` (or `android/…`) with every call. A 426 `update_required` means this version is too old: show the update screen.
- Errors look like `{"error": {"code": "daily_pass_limit"}, "request_id": "…"}`. Translate the code in the app.
- Lists are newest first, 30 at a time. Send the last `id` as `before` for more.
- Turn iPhone HEIC photos into JPEG before `POST /v1/files`. The body is the file itself.
- Digital ID: show `codes[0].code` as a QR until its `until`, then `codes[1]`, then ask again. The code is `D1.<member>.<minute>.<signature>`; `codeAt` in `lib/digital-id.ts` is what the gate's check has to repeat.

- Push: send what `getExpoPushTokenAsync` gives you to `PUT /v1/me/push-token` after every sign-in and whenever it changes. Make an Android channel called `default`. Each push carries `data.link`, the same as in `GET /v1/notifications`: open that screen when it is tapped.

## Notifications and timed jobs

- The database writes a notification when something happens (`15_notifications_and_push.sql`). To add one, add it there, in both languages.
- `lib/jobs.ts` sends them through Expo, about every 10 seconds. It tries again when Expo is down, and forgets phones that removed the app.
- What the night job writes (new fees, unused passes) reaches phones at 9 in the morning.
- Jobs have no web address. Cloudflare's clock starts them: times in `wrangler.jsonc`, what each one does in `worker.ts`.
- In the logs, `push_not_delivered` with `InvalidCredentials` means the Apple or Google key on expo.dev is wrong. `push_failed` with `UNAUTHORIZED` means `EXPO_ACCESS_TOKEN` is.

## Endpoints

| Address | Methods | Who |
|---|---|---|
| `/v1/access-requests` | GET, POST | signed in |
| `/v1/access-requests/[id]` | GET, PATCH | signed in |
| `/v1/access-requests/[id]/cancel` | POST | signed in |
| `/v1/access-requests/[id]/documents` | POST | signed in |
| `/v1/auth/code` | POST | anyone |
| `/v1/auth/refresh` | POST | anyone |
| `/v1/auth/register` | POST | anyone |
| `/v1/auth/sign-in` | POST | anyone |
| `/v1/auth/sign-out` | POST | signed in |
| `/v1/bookings` | GET, POST | signed in |
| `/v1/bookings/[id]` | PATCH | signed in |
| `/v1/bookings/[id]/cancel` | POST | signed in |
| `/v1/compounds` | GET | signed in |
| `/v1/digital-id` | GET | signed in |
| `/v1/digital-id/last-scan` | GET | signed in |
| `/v1/facilities` | GET | signed in |
| `/v1/facilities/[id]/hours` | GET | signed in |
| `/v1/fees` | GET | signed in |
| `/v1/files` | POST | signed in |
| `/v1/files/[id]` | GET | signed in |
| `/v1/gate-entries` | GET | signed in |
| `/v1/health` | GET | anyone |
| `/v1/help` | GET | signed in |
| `/v1/household-requests/[id]/cancel` | POST | signed in |
| `/v1/maintenance` | GET, POST | signed in |
| `/v1/maintenance/[id]` | GET | signed in |
| `/v1/maintenance/[id]/rating` | POST | signed in |
| `/v1/me` | GET, PATCH, DELETE | signed in |
| `/v1/me/code` | POST | signed in |
| `/v1/me/push-token` | PUT | signed in |
| `/v1/me/sign-in-number` | GET, POST, DELETE | signed in |
| `/v1/members/[id]` | DELETE | signed in |
| `/v1/members/[id]/changes` | POST | signed in |
| `/v1/notifications` | GET | signed in |
| `/v1/notifications/read` | POST | signed in |
| `/v1/passes` | GET, POST | signed in |
| `/v1/passes/[id]` | GET | signed in |
| `/v1/passes/[id]/cancel` | POST | signed in |
| `/v1/passes/left` | GET | signed in |
| `/v1/posts` | GET, POST | signed in |
| `/v1/posts/[id]` | GET, DELETE | signed in |
| `/v1/posts/[id]/read` | POST | signed in |
| `/v1/profile-changes` | GET, POST | signed in |
| `/v1/profile-changes/[id]/cancel` | POST | signed in |
| `/v1/shared-passes/[code]` | GET | anyone |
| `/v1/transfers` | GET, POST | signed in |
| `/v1/transfers/[id]/answer` | POST | signed in |
| `/v1/transfers/[id]/cancel` | POST | signed in |
| `/v1/units/[id]` | GET | signed in |
| `/v1/units/[id]/home` | GET | signed in |
| `/v1/units/[id]/members` | GET, POST | signed in |

### The compound dashboard

For office employees, in a browser only. They sign in with email and password, then a code from an authenticator app (`/auth/code`), and get a cookie for 12 hours. The first sign-in sets the app up. Every call checks the permission in the last column, and the database shows only their own compound.

| Address | Methods | Permission |
|---|---|---|
| `/v1/dash/access-requests` | GET | `access_requests`, view |
| `/v1/dash/access-requests/[id]` | GET | `access_requests`, view |
| `/v1/dash/access-requests/[id]/ask-document` | POST | `access_requests`, manage |
| `/v1/dash/access-requests/[id]/decide` | POST | `access_requests`, manage |
| `/v1/dash/activity` | GET | `activity_log`, view |
| `/v1/dash/activity/export` | GET | `activity_log`, view |
| `/v1/dash/analytics` | GET | `analytics`, view |
| `/v1/dash/apartments` | GET | `units`, view |
| `/v1/dash/apartments/[id]` | GET | `units`, view |
| `/v1/dash/apartments/[id]` | PATCH | `units`, manage |
| `/v1/dash/apartments/[id]/activity` | GET | `units`, view. Each part also needs its own page's permission |
| `/v1/dash/apartments/import` | POST | `units`, manage |
| `/v1/dash/auth/code` | POST | anyone |
| `/v1/dash/auth/forgot` | POST | anyone |
| `/v1/dash/auth/password` | POST | anyone |
| `/v1/dash/auth/sign-in` | POST | anyone |
| `/v1/dash/auth/sign-out` | POST | every employee |
| `/v1/dash/bookings/[id]` | GET | `facilities`, view |
| `/v1/dash/bookings/[id]/cancel` | POST | `facilities`, manage |
| `/v1/dash/entries` | GET | `gate_entries`, view |
| `/v1/dash/entries/export` | GET | `gate_entries`, view |
| `/v1/dash/facilities` | GET | `facilities`, view |
| `/v1/dash/facilities` | POST | `add_facilities`, manage |
| `/v1/dash/facilities/[id]` | PUT | `facilities`, manage |
| `/v1/dash/facilities/[id]/day` | GET | `facilities`, view |
| `/v1/dash/facilities/[id]/hours` | POST | `facilities`, manage |
| `/v1/dash/facilities/day` | GET | `facilities`, view |
| `/v1/dash/fees` | GET | `fees`, view |
| `/v1/dash/fees/[id]` | GET | `fees`, view |
| `/v1/dash/fees/[id]/payments` | POST | `fees`, manage |
| `/v1/dash/files` | POST | every employee |
| `/v1/dash/files/[id]` | GET | every employee |
| `/v1/dash/household-requests` | GET | `household`, view |
| `/v1/dash/household-requests/[id]/decide` | POST | `household`, manage |
| `/v1/dash/login-changes` | GET | `profile_changes`, view |
| `/v1/dash/login-changes/[id]/decide` | POST | `profile_changes`, manage |
| `/v1/dash/maintenance` | GET | `maintenance`, view |
| `/v1/dash/maintenance/[id]` | GET | `maintenance`, view |
| `/v1/dash/maintenance/[id]` | PATCH | `maintenance`, manage |
| `/v1/dash/me` | GET, PATCH | every employee |
| `/v1/dash/me/activity` | GET | every employee, only their own last lines |
| `/v1/dash/me/password` | POST | every employee |
| `/v1/dash/notifications` | GET, PATCH | every employee |
| `/v1/dash/overview` | GET | every employee |
| `/v1/dash/passes` | GET | `guest_passes`, view |
| `/v1/dash/passes/[id]` | GET | `guest_passes`, view |
| `/v1/dash/passes/[id]/cancel` | POST | `guest_passes`, manage |
| `/v1/dash/payments/[id]/undo` | POST | `fees`, manage |
| `/v1/dash/posts` | GET | `news`, view |
| `/v1/dash/posts` | POST | `news`, manage |
| `/v1/dash/posts/[id]` | PUT | `news`, manage |
| `/v1/dash/posts/[id]/decide` | POST | `news`, manage |
| `/v1/dash/profile-changes` | GET | `profile_changes`, view |
| `/v1/dash/profile-changes/[id]/decide` | POST | `profile_changes`, manage |
| `/v1/dash/settings` | GET | `settings`, view |
| `/v1/dash/settings` | PATCH | `settings`, manage |
| `/v1/dash/team` | GET | `team`, view |
| `/v1/dash/team` | POST | `add_employees`, manage |
| `/v1/dash/team/[id]` | PATCH | `team`, manage |
| `/v1/dash/team/[id]/invite` | POST | `add_employees`, manage |
| `/v1/dash/transfers` | GET | `access_requests`, view |
| `/v1/dash/transfers/[id]/decide` | POST | `access_requests`, manage |
| `/v1/dash/unit-types/[id]` | PATCH | `fees`, manage |
| `/v1/dash/units` | GET | `access_requests`, view |
| `/v1/dash/units` | POST | `units`, manage |

An employee who lost their phone: another manager resets the codes in Team and permissions. If there is no other manager, check who is asking, then run `UPDATE staff SET totp_secret = NULL, totp_last_step = NULL WHERE lower(email) = '…'` as the owner of the database.

Links to choose a password go out by email ([Resend](https://resend.com)). While developing without `RESEND_API_KEY`, the link is printed in the terminal.

## Put it online

1. A PostgreSQL 16 database. Load the schema and give `gatex_auth`, `gatex_app`, `gatex_dash` and `gatex_jobs` strong passwords.
2. Four Hyperdrive configurations, one per account, all with `--caching-disabled`. Put their ids in `wrangler.jsonc`.
3. `npx wrangler r2 bucket create gatex-files`. Keep it private.
4. `npx wrangler secret put` for every setting in `.env.example` except the four database addresses and `STORAGE_DIR`.
   For pushes: on expo.dev turn on **Enhanced security for push notifications**, then make the access token.
   `OLDEST_IOS_APP` and `OLDEST_ANDROID_APP` can wait until an old version has to stop. Set them only after the new version is in the stores.
5. Add the domain as a route in `wrangler.jsonc`, then `npm run deploy`.
