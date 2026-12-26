import { router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View } from 'react-native';
import { queries } from '@/lib/data';
import { useT } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import { Button } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

/** Takes the place of the whole app when a screen breaks. Starting again opens the home screen with fresh data. */
export function Crashed({ again }: { again: () => void }) {
  const t = useT();
  const c = useTheme();
  useEffect(() => SplashScreen.hide(), []); // it may have broken before the first screen
  const restart = () => {
    queries.clear();
    router.replace('/');
    again();
  };
  return (
    <Screen top footer={<Button testID="start-again" label={t.startAgain} onPress={restart} />}>
      <View style={{ marginTop: 48 }}><Icon name="error" size={44} color={c.accent} /></View>
      <Text kind="hero">{t.crashedTitle}</Text>
      <Text color="text2">{t.crashedBody}</Text>
    </Screen>
  );
}
