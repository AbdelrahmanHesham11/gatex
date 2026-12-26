import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

const KEY = 'refresh_token';
// Stays on this phone: not in backups, and not moved to a new phone.
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

// iPhones keep the Keychain after an app is deleted. A new install must start signed out.
const installed = new File(Paths.document, 'installed');
// Somebody signed in on this phone before. Also gone when the app is deleted.
const returning = new File(Paths.document, 'returning');
let before = returning.exists;
function remember() {
  if (before) return;
  before = true;
  try { returning.create(); } catch { /* the welcome screen shows once more */ }
}
let token: string | null = null;
try {
  token = SecureStore.getItem(KEY, options);
  if (!installed.exists) {
    if (token) void SecureStore.deleteItemAsync(KEY, options);
    token = null;
    installed.create();
  }
} catch { /* the saved key can't be read any more: sign in again */ }
if (token) remember();

const listeners = new Set<() => void>();
const endings = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** The refresh token, in Keychain or Keystore. Having one means signed in. */
export const session = {
  token: () => token,
  save(next: string) {
    const first = !token;
    token = next;
    SecureStore.setItem(KEY, next, options);
    remember();
    if (first) changed();
  },
  end() {
    token = null;
    void SecureStore.deleteItemAsync(KEY, options);
    endings.forEach((e) => e());
    changed();
  },
  /** Runs whenever the session ends, whoever ended it. */
  onEnd(run: () => void) { endings.add(run); },
};

const listen = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useSignedIn = () => useSyncExternalStore(listen, () => !!token);
/** False until the first sign-in on this phone. */
export const useReturning = () => useSyncExternalStore(listen, () => before);
