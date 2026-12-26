import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'ar';
export type Theme = 'system' | 'light' | 'dark';
interface Look { lang: Lang; theme: Theme; setLang: (l: Lang) => void; setTheme: (t: Theme) => void; t: (en: string, ar: string) => string }

const Context = createContext<Look>(null!);
/** `t('Approve', 'قبول')` gives the text in the chosen language. */
export const useLook = () => useContext(Context);

const read = <T extends string>(key: string, options: readonly T[], other: T) => {
  try { const v = localStorage.getItem(key) as T; return options.includes(v) ? v : other; } catch { return other; }
};
const save = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private window */ } };

export function LookProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState(() => {
    const asked = new URLSearchParams(window.location.search).get('lang'); // the app opens /terms?lang=ar
    return asked === 'ar' || asked === 'en' ? asked : read<Lang>('gatex-language', ['en', 'ar'], navigator.language.startsWith('ar') ? 'ar' : 'en');
  });
  const [theme, setTheme] = useState(() => read<Theme>('gatex-theme', ['system', 'light', 'dark'], 'system'));
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    save('gatex-language', lang);
  }, [lang]);
  useEffect(() => { document.documentElement.dataset.theme = theme; save('gatex-theme', theme); }, [theme]);
  return <Context value={{ lang, theme, setLang, setTheme, t: (en, ar) => (lang === 'ar' ? ar : en) }}>{children}</Context>;
}
