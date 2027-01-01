# Try the whole thing

Starts a new database, the API and the website on this computer. Nothing is kept: Ctrl+C stops them and removes the database. Run it in `residential_app`:

```bash
pnpm run dev            # an empty compound with one manager
pnpm run dev --sample   # Nakheel Gardens: 70 apartments and a year of history
```

It needs PostgreSQL 16 and `npm install` in `../residential_backend` and `../residential_frontend`.

**A fixed login:** put `DEMO_EMAIL=` and `DEMO_PASSWORD=` in `demo/.env.local`. Git leaves that file out. Without it, you choose a password each time:

**Sign in:** your browser opens a page to choose a password (the link is also printed in the terminal). Then scan the QR code with an authenticator app. After that, sign in with the email that the script prints.

| File | What |
| --- | --- |
| `sample.sql` | The sample. Dates count from today, so there is always something waiting. It stops if the database already has a compound |
| `files.mjs` | Draws the contracts and ID cards that the sample requests have |

The people, numbers and documents are invented. The sample is never loaded by the API, the schema or a deploy, only by `--sample`.
