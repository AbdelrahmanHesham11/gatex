import { isRunningInExpoGo } from 'expo';
import { getLocales } from 'expo-localization';
import { LocaleProvider } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { createContext, use, useState, type PropsWithChildren } from 'react';
import { Appearance, I18nManager, Platform, Settings as AppleSettings, View } from 'react-native';
import { ar, en, type Words } from './words';

export type Language = 'en' | 'ar';
export type ThemeChoice = 'system' | 'light' | 'dark';

interface Settings {
  language: Language;
  rtl: boolean;
  t: Words;
  theme: ThemeChoice;
  setLanguage: (language: Language) => void;
  setTheme: (theme: ThemeChoice) => void;
}
const Context = createContext<Settings | null>(null);

const applyTheme = (theme: ThemeChoice) => Appearance.setColorScheme(theme === 'system' ? 'auto' : theme);
/** Content turns around at once. Native parts, like the tab bar, follow the next time the app opens. */
const applyDirection = (language: Language) => {
  I18nManager.allowRTL(language === 'ar');
  I18nManager.forceRTL(language === 'ar');
  // iOS picks the direction of its own parts from the language it finds here when the app opens
  if (Platform.OS === 'ios' && !isRunningInExpoGo()) AppleSettings.set({ AppleLanguages: [language] });
};

const saved = SecureStore.getItem('language');
const firstLanguage: Language = saved === 'ar' || saved === 'en' ? saved : getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'en';
const savedTheme = SecureStore.getItem('theme');
const firstTheme: ThemeChoice = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'system';
applyTheme(firstTheme);
applyDirection(firstLanguage);
/** The direction the native parts have until the app closes. Expo Go has no Arabic, so there it is always left to right. */
export const nativeRtl = firstLanguage === 'ar' && !(Platform.OS === 'ios' && isRunningInExpoGo());

let current = firstLanguage;
/** For requests made outside a component. */
export const currentLanguage = () => current;

export function SettingsProvider({ children }: PropsWithChildren) {
  const [language, changeLanguage] = useState(firstLanguage);
  const [theme, changeTheme] = useState(firstTheme);
  const rtl = language === 'ar';
  const settings: Settings = {
    language, rtl, theme, t: rtl ? ar : en,
    setLanguage(next) {
      current = next;
      SecureStore.setItem('language', next);
      applyDirection(next);
      changeLanguage(next);
    },
    setTheme(next) {
      SecureStore.setItem('theme', next);
      applyTheme(next);
      changeTheme(next);
    },
  };
  return (
    <Context value={settings}>
      <LocaleProvider direction={rtl ? 'rtl' : 'ltr'}>
        <View style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr' }}>{children}</View>
      </LocaleProvider>
    </Context>
  );
}

export function useSettings() {
  const settings = use(Context);
  if (!settings) throw new Error('SettingsProvider is missing');
  return settings;
}
export const useT = () => useSettings().t;
