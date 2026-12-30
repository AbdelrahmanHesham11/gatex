// The Keychain. Here: this browser's storage.
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 0;
export const getItem = (key: string) => localStorage.getItem(`secure:${key}`);
export const setItem = (key: string, value: string) => localStorage.setItem(`secure:${key}`, value);
export const setItemAsync = async (key: string, value: string) => setItem(key, value);
export const deleteItemAsync = async (key: string) => localStorage.removeItem(`secure:${key}`);
