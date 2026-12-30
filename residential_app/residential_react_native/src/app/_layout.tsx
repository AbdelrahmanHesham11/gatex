import { CatchCrashes } from '@/lib/crashes'; // first, so that it also hears about errors while the rest loads
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { Fraunces_400Regular } from '@expo-google-fonts/fraunces/400Regular';
import { NotoNaskhArabic_500Medium } from '@expo-google-fonts/noto-naskh-arabic/500Medium';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { View } from 'react-native';
import { activeUnits, finishSignOut, queries, refresh, signOut, useMe } from '@/lib/data';
import { openLink } from '@/lib/links';
import { listenToPush, registerPush } from '@/lib/push';
import { useReturning, useSignedIn } from '@/lib/session';
import { SettingsProvider, useSettings } from '@/lib/settings';
import { ios, useTheme } from '@/lib/theme';
import { useTooOld } from '@/lib/version';
import { Overlays } from '@/ui/ask';
import { Button } from '@/ui/basics';
import { useBar } from '@/ui/header';
import { Load, Screen } from '@/ui/screen';
import { Crashed } from '@/features/crashed';
import { UpdateApp } from '@/features/update';

void SplashScreen.preventAutoHideAsync();

export default function Root() {
  return (
    <QueryClientProvider client={queries}>
      <SettingsProvider>
        <CatchCrashes fallback={({ resetError }) => <Crashed again={resetError} />}><App /></CatchCrashes>
      </SettingsProvider>
    </QueryClientProvider>
  );
}

function App() {
  const c = useTheme();
  const { t } = useSettings();
  const [fonts, fontError] = useFonts({ Fraunces: Fraunces_400Regular, NotoNaskhArabic: NotoNaskhArabic_500Medium });
  const signedIn = useSignedIn();
  const tooOld = useTooOld();
  const me = useMe();
  const inside = signedIn && activeUnits(me.data).length > 0;
  const ready = (fonts || fontError) && (!signedIn || me.data || me.error);

  useEffect(() => { if (ready) SplashScreen.hide(); }, [ready]);
  useEffect(() => {
    void finishSignOut();
    return onlineManager.subscribe((online) => { if (online) void finishSignOut(); });
  }, []);
  useEffect(() => { void SystemUI.setBackgroundColorAsync(c.bg); }, [c.bg]);
  useEffect(() => {
    if (!inside) return;
    registerPush().catch(() => {});
    return listenToPush((link) => void openLink(link), () => void refresh('/v1/notifications', '/v1/units', '/v1/passes', '/v1/maintenance'));
  }, [inside]);

  if (!ready) return null;
  const base = c.dark ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, primary: c.accent, background: c.bg, card: c.bg, text: c.text, border: c.line, notification: c.accent } };
  return (
    <ThemeProvider value={theme}>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {tooOld ? <UpdateApp /> : signedIn && !me.data
          ? <Screen top footer={<Button kind="text" label={t.signOut} onPress={() => void signOut()} />}><Load of={me}>{() => null}</Load></Screen>
          : <Screens signedIn={signedIn} inside={inside} />}
        <Overlays />
      </View>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}

function Screens({ signedIn, inside }: { signedIn: boolean; inside: boolean }) {
  const { t } = useSettings();
  const returning = useReturning();
  // Making something new slides up on iPhone
  const sheet = { presentation: ios ? ('modal' as const) : ('card' as const) };
  const start = inside ? '(tabs)' : signedIn ? 'join' : returning ? 'login' : 'welcome'; // the welcome is only for the first time
  return (
    <Stack screenOptions={useBar()}>
      <Stack.Protected guard={inside} redirectTo={start}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t.home }} />
        <Stack.Screen name="passes/new" options={{ title: t.newPass, ...sheet }} />
        <Stack.Screen name="passes/[id]" options={{ title: t.passDetails }} />
        <Stack.Screen name="digital-id" options={{ title: t.digitalId }} />
        <Stack.Screen name="maintenance/index" options={{ title: t.maintenance }} />
        <Stack.Screen name="maintenance/new" options={{ title: t.newRequest, ...sheet }} />
        <Stack.Screen name="maintenance/[id]" options={{ title: t.requestTitle }} />
        <Stack.Screen name="bookings/index" options={{ title: t.yourBookings }} />
        <Stack.Screen name="bookings/[id]" options={{ title: t.yourBooking }} />
        <Stack.Screen name="bookings/new" options={{ title: '' }} />
        <Stack.Screen name="bookings/change" options={{ title: t.changeTime, ...sheet }} />
        <Stack.Screen name="posts/index" options={{ title: t.community }} />
        <Stack.Screen name="posts/[id]" options={{ title: '' }} />
        <Stack.Screen name="notifications" options={{ title: t.notifications }} />
        <Stack.Screen name="fees/[unitId]" options={{ title: t.payments }} />
        <Stack.Screen name="apartments" options={{ title: t.myApartments }} />
        <Stack.Screen name="edit-profile" options={{ title: t.editProfile }} />
        <Stack.Screen name="my-details" options={{ title: t.myDetails }} />
        <Stack.Screen name="change-number" options={{ title: t.changeMobile, ...sheet }} />
        <Stack.Screen name="household" options={{ title: t.householdMembers }} />
        <Stack.Screen name="members/new" options={{ title: t.addMember, ...sheet }} />
        <Stack.Screen name="members/[id]" options={{ title: t.memberDetails }} />
        <Stack.Screen name="help" options={{ title: t.helpShort }} />
        <Stack.Screen name="transfers/[id]" options={{ title: t.transferTitle }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !inside} redirectTo={start}>
        <Stack.Screen name="join" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn} redirectTo={start}>
        <Stack.Screen name="access-requests/new" options={{ title: t.applyTitle, ...sheet }} />
        <Stack.Screen name="access-requests/[id]" options={{ title: t.applicationTitle }} />
        <Stack.Screen name="change-sign-in-number" options={{ title: t.signInNumberTitle, ...sheet }} />
        <Stack.Screen name="login-changes/[id]" options={{ title: t.signInNumberTitle }} />
        <Stack.Screen name="delete-account" options={{ title: t.deleteAccount, ...sheet }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn} redirectTo={start}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="register" options={{ title: '' }} />
        <Stack.Screen name="login" options={{ title: '' }} />
        <Stack.Screen name="forgot-password" options={{ title: '' }} />
      </Stack.Protected>
    </Stack>
  );
}
