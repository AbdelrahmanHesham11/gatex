# GateX website

The compound dashboard, where management approves requests and runs the compound. It also has the few public pages the app needs. Residents themselves only use the app.

## Start it

1. Start the API first: `npm run dev` in `../residential_backend`.
2. Here: `npm install` (once), then `npm start`.
3. Open http://localhost:3001

The port must stay 3001, because the API only accepts the addresses in its `WEB_ORIGINS`.

**First sign-in:** press "Forgot your password?" and type the employee's email. Without a Resend key, the link is printed in the terminal of the API.

**Everything at once, on an empty computer:** `../demo/run.sh` starts a database, the API and this website. See [demo](../demo/README.md).

## Where things are

| Folder | What |
| --- | --- |
| `src/dashboard` | One file per page. `shell.tsx` is the menu, `door.tsx` the sign-in pages, `queue.tsx` the list and the approve/reject part that all requests share, `export.tsx` the "Export for Excel" window |
| `src/guest` | Pages anybody can open: `/p/<code>` a guest's pass, `/j/<code>` a family invitation, `/terms`, `/privacy` and `/delete-account` |
| `src/ui` | Buttons, fields, dialogs, icons, colors. `charts.tsx` has the charts of the analytics page |
| `src/lib` | The API client, dates and money, the two languages, error texts. `address.ts` keeps filters in the address, `sheet.ts` reads .xlsx and .csv files in the browser |

- Every text is written in both languages: `t('Approve', 'قبول')`.
- The menu hides pages an employee can't open, but that is only for comfort. The API checks every call, and the database shows only the employee's own compound.

## Publish it (Cloudflare)

Put the settings of `.env.example` in `.env.production.local`, then `npm run deploy`. The website and the API must be on the same domain, such as `app.example.com` and `api.example.com`, or the browser won't send the sign-in cookie. Add the website's address to `WEB_ORIGINS` and `WEB_URL` of the API.

**Before the app goes into the stores:** put the Terms and the Privacy Policy in `src/guest/legal`, one file per language. `# ` starts a heading, `- ` a list item, an empty line a new paragraph. An empty file shows "not published yet".
