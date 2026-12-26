import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, keepTokens, type Tokens } from '@/lib/api';
import { useAction } from '@/lib/data';
import { useSettings } from '@/lib/settings';
import { Button, ErrorNote } from '@/ui/basics';
import { PasswordField, PhoneField, toMobile } from '@/ui/form';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

export default function LogIn() {
  const { t, language, theme, setLanguage } = useSettings();
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run, clear } = useAction();
  const mobile = toMobile(typed);
  const ready = !!mobile && password.length >= 8;
  async function logIn() {
    if (!ready) return;
    await run(async () => {
      keepTokens(await api.open<Tokens>('/v1/auth/sign-in', { mobile, password, client: 'app' }));
      api.patch('/v1/me', { language, theme }).catch(() => {});
    });
  }
  return (
    <Screen
      footer={<>
        <Button testID="log-in" label={t.logIn} onPress={() => void logIn()} busy={busy} disabled={!ready} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          <Text kind="sub">{t.newHere}</Text>
          <Button small testID="get-started" kind="text" label={t.getStarted} onPress={() => router.push('/register')} />
        </View>
      </>}>
      <View style={{ alignItems: 'flex-end' }}>
        <Button small testID="language" kind="text" label={t.otherLanguage} onPress={() => setLanguage(language === 'ar' ? 'en' : 'ar')} />
      </View>
      <Text kind="hero">{t.loginTitle}</Text>
      <View style={{ marginTop: 12, gap: 14 }}>
        <PhoneField testID="mobile" label={t.mobile} value={typed} onChangeText={(x) => { setTyped(x); clear(); }} autoFocus />
        <PasswordField testID="password" label={t.password} value={password} onChangeText={(x) => { setPassword(x); clear(); }} returnKeyType="done" onSubmitEditing={() => void logIn()} />
        <ErrorNote>{error}</ErrorNote>
        <View style={{ alignItems: 'flex-start' }}>
          <Button small testID="forgot" kind="text" label={t.forgotPassword} onPress={() => router.push({ pathname: '/forgot-password', params: { typed } })} />
        </View>
      </View>
    </Screen>
  );
}
