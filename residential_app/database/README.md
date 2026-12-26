# GateX database

PostgreSQL 16 schema for the resident app, the compound dashboard, the admin dashboard, technicians and guards.
Nothing here has been deployed.

Explained version, with every table and rule: https://claude.ai/artifact/FNyJAVQ9nFtYBdwEty95MF

## Load it into an empty database

The files must run in order, as the database owner:

```sh
createdb gatex
cat residential_app/database/schema/*.sql | psql -1 -v ON_ERROR_STOP=1 gatex
```

Database accounts belong to the whole server, so don't load two databases on one server at the same moment.

## Before the API can use it

1. Give each account a password: `gatex_auth`, `gatex_app`, `gatex_dash`, `gatex_admin`, `gatex_jobs`.
2. Create the signing key, and give the API the same key as a secret:
   `INSERT INTO private.signing_key (secret) VALUES (gen_random_bytes(32));`
3. Add the first super admin by hand. After that, use `add_admin`.

Never commit passwords or the signing key.

## Which account to use

| Account | For |
|---|---|
| `gatex_auth` | Signing in |
| `gatex_app` | Residents |
| `gatex_dash` | Employees: office, technicians and guards |
| `gatex_admin` | The GateX team |
| `gatex_jobs` | Timed jobs |

Every request from residents, employees and admins must say who is asking, inside its transaction:

```sql
BEGIN;
SELECT set_config('app.actor', $1, true);  -- 'user:12:<expiry>:<signature>'
-- queries
COMMIT;
```

The first part is `user`, `staff` or `admin`, then the person's id, then the expiry in Unix seconds. The signature is the
hex HMAC-SHA256 of `user:12:<expiry>` with the signing key. Without a valid one, queries return no rows.

## Timed jobs

| When | Run |
|---|---|
| Every minute | `SELECT publish_due_posts();` |
| Every hour | `SELECT run_hourly_jobs();` |
| Every day, after midnight in Cairo | `CALL run_daily_jobs();` |

The resident backend already runs these (`lib/jobs.ts` there). Don't run them a second time from somewhere else.

## Notifications

Triggers in `15_notifications_and_push.sql` write them, so any API that changes a status tells the resident without doing anything.
Each one also goes into `push_messages` for every phone the person uses, and the every-minute job sends them.

The triggers in `17_dashboard_pages.sql` do the same for employees: each one is told only about pages they may open, unless they turned that alert off. These are kept for 6 months.

## Tests

```sh
residential_app/database/tests/run.sh       # about 12 seconds; add -v to see every check
```

It starts its own temporary PostgreSQL 16 server and removes it at the end, so it never touches another database.
Run it after every change to the schema. It covers attacks through each account, normal use, the business rules, SQL injection
and many people acting at the same moment. It tests the database only: the API and the apps need their own tests.
