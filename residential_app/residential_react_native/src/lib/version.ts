import Constants from 'expo-constants';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/** Sent with every call. The server refuses versions that are too old (OLDEST_IOS_APP and OLDEST_ANDROID_APP there). */
export const appVersion = `${Platform.OS}/${Constants.expoConfig?.version ?? '0.0.0'}`;

/** This app's page in the store. Unknown until EXPO_PUBLIC_APP_STORE_URL or the Android package is set. */
export const storeUrl = Platform.OS === 'ios'
  ? process.env.EXPO_PUBLIC_APP_STORE_URL
  : Constants.expoConfig?.android?.package && `https://play.google.com/store/apps/details?id=${Constants.expoConfig.android.package}`;

let old = false;
const listeners = new Set<() => void>();
export function markTooOld() {
  if (old) return;
  old = true;
  listeners.forEach((l) => l());
}
const listen = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** True once the server said this version is too old, until the app starts again. */
export const useTooOld = () => useSyncExternalStore(listen, () => old);
