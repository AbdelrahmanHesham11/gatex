import * as WebBrowser from 'expo-web-browser';
import { SITE } from '@/lib/api';
import { currentLanguage, useT } from '@/lib/settings';
import { Text } from '@/ui/text';

/** The texts are on the website, so changing them needs no new version of the app. */
export const openLegal = (page: 'terms' | 'privacy') => void WebBrowser.openBrowserAsync(`${SITE}/${page}?lang=${currentLanguage()}`).catch(() => {});

export function TermsLine() {
  const t = useT();
  const link = (page: 'terms' | 'privacy') => <Text testID={page} kind="small" color="accent" accessibilityRole="link" onPress={() => openLegal(page)} style={{ textDecorationLine: 'underline' }}>{t[page]}</Text>;
  return <Text kind="small" center>{t.termsStart}{link('terms')}{t.termsAnd}{link('privacy')}.</Text>;
}
