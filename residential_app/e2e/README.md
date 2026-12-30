# End-to-end tests

Everything together, as people use it: the real website, the screens of the real app, the real API and a real PostgreSQL. An employee and residents each have their own browser, and the tests follow each other like a week in a compound.

## Run them

You need PostgreSQL 16 and Google Chrome on the computer. Run `npm install` here, in `residential_backend`, `residential_frontend` and `residential_react_native`. Then, in this folder:

```bash
npm test
LOOK=1 npm test   # shows the browsers
```

Everything is temporary: a new database, made-up keys, and stand-ins for WhatsApp and email. Nothing is sent. Don't run this at the same time as `npm test` in `residential_backend`, because both build the API in the same folder. When a test fails, everybody's screen is in `pictures`.

## What is tested

- Signing in, for employees with the authenticator codes and for residents with a code by WhatsApp
- Guest passes, payments, bookings, joining with documents, household members and repairs, from one side to the other
- Bad signal: `loseAnswer('POST', /payments$/)` lets the server do the work and then drops the answer. The person tries again, and it must have happened once
- Who may see what: a driver, and an employee who may only look
- Losing access: a lost phone, a stopped employee, signing out without internet
- Every page of the dashboard on a computer and a phone, and the main screens of the app, in English and Arabic. None may be empty, stick out at the side or report an error

## What isn't

The app runs in a browser here. The camera, Keychain, pushes, brightness, Android's own tab bar and real bad signal need a real phone. `app/stand-ins` has the parts that were replaced.

## Add a journey

Write a `step` in `journeys.test.ts`. A step that fails skips the rest of its group. `world.ts` has the people and the helpers `tap`, `type`, `see`, `one` and `sql`.
