# GateX resident app

The iPhone and Android app for residents: guest passes, digital ID, bookings, maintenance, news, payments and household. English and Arabic, light and dark. Built with Expo; it talks to `../residential_backend`.

## Run it

1. Start the backend: in `../residential_backend`, run `npm run dev` (port 3000).
2. Here: `npm install`, then `npm run ios` or `npm run android`.

The app finds the backend on the same computer by itself. To use another one, put this in `.env.local`:

    EXPO_PUBLIC_API_URL=https://api.example.com
    EXPO_PUBLIC_WEB_URL=https://app.example.com

The second is the website (`../residential_frontend`) with the Terms and the Privacy Policy; without it the app looks for it on this computer, port 3001. Real builds need both, and they must start with `https://`.

**Android 17 and later in Expo Go:** if "Send code" keeps waiting, Android is blocking the local network. Allow it once:

    adb shell pm grant host.exp.exponent android.permission.ACCESS_LOCAL_NETWORK

## What Expo Go can't show

- Push notifications on Android.
- On iPhone in Arabic, page titles stay small.

- Crash reports.

All of them work in a real build.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/app` | The screens. The file name is the address |
| `src/features` | Parts that belong to one subject, such as bookings or passes |
| `src/ui` | Buttons, fields, cards. Each follows Apple's rules on iPhone and Material 3 on Android |
| `src/lib` | API client, sign-in, settings, colors (`theme.ts`) and all texts in both languages (`words.ts`) |

A new text goes in `words.ts` with both languages. A new color goes in `theme.ts` with both themes.

## Crash reports

Crashes and unexpected errors go to Expo: open the project on expo.dev, then **Observe > Errors**. It uses the Expo account, so there is no other service to sign up for. The free plan takes 100,000 events a month.

- `src/lib/crashes.tsx` decides what is sent. Only errors are, and never a name, phone number or apartment. Lost connections and refusals from the server are left out.
- When a screen breaks, `src/features/crashed.tsx` takes its place with a "Start again" button.
- If the whole app closes, the report is sent the next time it opens.
- Builds made on this computer (debug) send nothing.
- `eas.json` uploads what Expo needs to show file names and line numbers. This works only for builds made on Expo's servers.
- The Privacy Policy and both stores' privacy forms must mention it. The answers are in [Expo's guide](https://docs.expo.dev/eas/observe/reference/store-privacy-declarations/).

To try it, make a build with `throw new Error('test')` in a button, press it, open the app again, and look for it on expo.dev.

## Before the first real build

1. Choose the app's identifier and add it to `app.json`: `ios.bundleIdentifier` and `android.package`. It can't change after release.
2. The app is linked to the Expo project [`@1abdelrahman77/gatex`](https://expo.dev/accounts/1abdelrahman77/projects/gatex). Sign in with `npx eas-cli login`; that account must be able to use the project.
3. `npx eas-cli credentials` sets up the Apple and Google push keys.
4. Set `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WEB_URL` for the build in Expo. Add `EXPO_PUBLIC_APP_STORE_URL` once Apple gives the app its address: the update screen opens it.

Each release needs a higher `version` in `app.json`. To stop old versions, raise `OLDEST_IOS_APP` or `OLDEST_ANDROID_APP` in the backend after the new version is in the store.

## Checks

    npx tsc --noEmit
    npm run lint
