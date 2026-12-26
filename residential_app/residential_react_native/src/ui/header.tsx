import { router, Stack } from 'expo-router';
import { nativeRtl, useSettings } from '@/lib/settings';
import { ios, useTheme } from '@/lib/theme';
import { serif } from './text';

/** The native bar: glass and large titles on iPhone, Material's top app bar on Android. */
export function useBar(large = false) {
  const c = useTheme();
  const { rtl } = useSettings();
  const fontFamily = serif(rtl);
  // iOS draws a large title mirrored while its own direction differs, so then the title is a normal one
  return {
    contentStyle: { backgroundColor: c.bg },
    headerTintColor: c.text,
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal' as const,
    ...(ios
      ? { headerTitleStyle: { fontFamily, fontSize: 19 }, headerLargeTitleStyle: { fontFamily, fontSize: 32 }, headerLargeTitleEnabled: large && rtl === nativeRtl }
      : { headerStyle: { backgroundColor: c.bg }, headerTitleStyle: { fontFamily, fontSize: 23 } }),
  };
}

/** A tab: its own native bar, with a large title on iPhone. */
export function TabStack({ title }: { title?: string }) {
  return <Stack screenOptions={useBar(true)}><Stack.Screen name="index" options={title ? { title } : { headerShown: false }} /></Stack>;
}

/** iPhone pages that slide up have no back button, so they get a cross. */
export function CloseButton() {
  const { t } = useSettings();
  if (!ios) return null;
  return <Stack.Toolbar placement="left"><Stack.Toolbar.Button icon="xmark" accessibilityLabel={t.close} onPress={() => router.back()} /></Stack.Toolbar>;
}
/** The main action of a list goes in the bar on iPhone. Android has the floating button. */
export function BarAdd({ label, onPress }: { label: string; onPress: () => void }) {
  if (!ios) return null;
  return <Stack.Toolbar placement="right"><Stack.Toolbar.Button icon="plus" accessibilityLabel={label} onPress={onPress} /></Stack.Toolbar>;
}
