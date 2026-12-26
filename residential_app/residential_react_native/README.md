# GateX resident app

The iPhone and Android app for residents: guest passes, digital ID, bookings, maintenance, news, payments and household. English and Arabic, light and dark. Built with Expo; it talks to `../residential_backend`.

## Run it

1. Start the backend: in `../residential_backend`, run `npm run dev` (port 3000).
2. Here: `npm install`, then `npm run ios` or `npm run android`.

The app finds the backend on the same computer by itself. To use another one, put this in `.env.local`:

    EXPO_PUBLIC_API_URL=https://api.example.com

Real builds need this address, and it must start with `https://`.

**Android 17 and later in Expo Go:** if "Send code" keeps waiting, Android is blocking the local network. Allow it once:

    adb shell pm grant host.exp.exponent android.permission.ACCESS_LOCAL_NETWORK

## What Expo Go can't show

- Push notifications on Android.
- On iPhone in Arabic, page titles stay small.

Both work in a real build.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/app` | The screens. The file name is the address |
| `src/features` | Parts that belong to one subject, such as bookings or passes |
| `src/ui` | Buttons, fields, cards. Each follows Apple's rules on iPhone and Material 3 on Android |
| `src/lib` | API client, sign-in, settings, colors (`theme.ts`) and all texts in both languages (`words.ts`) |

A new text goes in `words.ts` with both languages. A new color goes in `theme.ts` with both themes.

## Before the first real build

1. Choose the app's identifier and add it to `app.json`: `ios.bundleIdentifier` and `android.package`. It can't change after release.
2. `npx eas-cli init` links the app to your Expo account. Push notifications need this.
3. `npx eas-cli credentials` sets up the Apple and Google push keys.
4. Set `EXPO_PUBLIC_API_URL` for the build in Expo.

## Checks

    npx tsc --noEmit
    npm run lint
