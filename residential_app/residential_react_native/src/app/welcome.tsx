import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { useSettings } from '@/lib/settings';
import { brown, useTheme } from '@/lib/theme';
import { Button, Touch } from '@/ui/basics';
import { Text } from '@/ui/text';

export default function Welcome() {
  const c = useTheme();
  const { t, language, setLanguage } = useSettings();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.page, { backgroundColor: c.bg, paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
      <View style={styles.top}>
        <Touch testID="language" accessibilityLanguage={language === 'ar' ? 'en' : 'ar'} onPress={() => setLanguage(language === 'ar' ? 'en' : 'ar')} style={[styles.language, { backgroundColor: c.card }]}>
          <Text kind="strong">{t.otherLanguage}</Text>
        </Touch>
      </View>
      <View style={styles.middle}><Gate accent={c.accent} /></View>
      <View style={{ gap: 12 }}>
        <Text kind="hero">{t.welcomeTitle}</Text>
        <Text color="text2">{t.welcomeBody}</Text>
        <View style={{ marginTop: 16, gap: 12 }}>
          <Button testID="get-started" label={t.getStarted} onPress={() => router.push('/register')} />
          <Button testID="log-in" kind="tonal" label={t.logIn} onPress={() => router.push('/login')} />
          <Text kind="small" center>{t.poweredBy}</Text>
        </View>
      </View>
    </View>
  );
}

/** The arch of the home screen, as a gate with a lit window. */
const Gate = ({ accent }: { accent: string }) => (
  <Svg width={230} height={250} viewBox="0 0 230 250" accessible={false}>
    <Path d="M15 250V115a100 100 0 0 1 200 0v135z" fill={brown.bg} />
    <Path d="M55 250V125a60 60 0 0 1 120 0v125z" fill="#2A1C14" />
    <Path d="M55 250V125a60 60 0 0 1 60-60v185z" fill={accent} opacity={0.9} />
    {[75, 95].map((x) => <Rect key={x} x={x} y={96} width={5} height={154} rx={2.5} fill="#2A1C14" opacity={0.55} />)}
    {[135, 155].map((x) => <Rect key={x} x={x} y={96} width={5} height={154} rx={2.5} fill="#E8D9C4" opacity={0.35} />)}
    <Rect x={106} y={168} width={5} height={24} rx={2.5} fill="#F7F1E8" />
    <Rect x={119} y={168} width={5} height={24} rx={2.5} fill="#F7F1E8" />
  </Svg>
);
const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 20 },
  top: { alignItems: 'flex-end' },
  language: { minHeight: 48, borderRadius: 24, paddingHorizontal: 20, justifyContent: 'center' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 180 },
});
