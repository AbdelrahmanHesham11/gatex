import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { View, type TextInput } from 'react-native';
import { api, ApiError, keepTokens, OfflineError, type Tokens } from '@/lib/api';
import { useAction } from '@/lib/data';
import { maskMobile } from '@/lib/format';
import { isEasy } from '@/lib/password';
import { useSettings } from '@/lib/settings';
import { say } from '@/ui/ask';
import { Button, ErrorNote } from '@/ui/basics';
import { PasswordField, PhoneField, toMobile } from '@/ui/form';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { CodeStep } from './code-step';
import { TermsLine } from './legal';

/** Number, password twice, then the code. For a new account and for a forgotten password. */
export function ChoosePassword({ title, body, passwordLabel, terms, mobile: known = '' }: { title: string; body: string; passwordLabel: string; terms?: boolean; mobile?: string }) {
  const { t, language, theme } = useSettings();
  const [typed, setTyped] = useState(known);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [left, setLeft] = useState(false); // left the second field, so a difference is no longer just half typed
  const [step, setStep] = useState<'form' | 'code'>('form');
  const { busy, error, run, clear } = useAction();
  const sent = useRef<string | null>(null); // the code whose answer never came
  const second = useRef<ComponentRef<typeof TextInput>>(null);
  const mobile = toMobile(typed);
  const differ = again.length > 0 && password !== again && (left || again.length >= password.length);
  const easy = password.length >= 8 && isEasy(password, mobile ?? '');
  const ready = !!mobile && password.length >= 8 && !easy && password === again;
  const send = (channel: 'whatsapp' | 'sms') => api.open('/v1/auth/code', { mobile, channel, language });

  async function next() {
    if (ready && (await run(() => send('whatsapp').catch((e) => {
      // A code went out seconds ago, but its answer got lost: go and enter it
      if (!(e instanceof ApiError && e.code === 'wait_before_resend')) throw e;
    })))) setStep('code');
  }
  const signIn = () => api.open<Tokens>('/v1/auth/sign-in', { mobile, password, client: 'app' });
  if (step === 'code' && mobile) {
    return (
      <CodeStep
        title={t.codeTitle} body={t.codeBody(maskMobile(mobile))} action={t.verify} send={send} back={{ label: t.changeDetails, run: () => setStep('form') }}
        confirm={async (code) => {
          try {
            keepTokens(await api.open<Tokens>('/v1/auth/register', { mobile, code, password, reset: !terms, client: 'app', language }));
          } catch (e) {
            // Signing up never replaces a password that somebody already has
            if (e instanceof ApiError && e.code === 'account_exists') { say(t.errors.account_exists); router.replace('/login'); }
            // The code works once. If only the answer got lost, the account is there and has this password.
            const lost = e instanceof OfflineError || (e instanceof ApiError && e.code === 'wrong_code' && sent.current === code);
            sent.current = e instanceof OfflineError ? code : null;
            const tokens = lost ? await signIn().catch(() => null) : null;
            if (!tokens) throw e;
            keepTokens(tokens);
          }
          // They read the terms line before asking for the code
          if (terms) api.patch('/v1/me', { language, theme, accept_terms: true }).catch(() => {});
        }}
      />
    );
  }
  return (
    <Screen
      footer={<>
        <Button testID="send-code" label={t.sendCode} onPress={() => void next()} busy={busy} disabled={!ready} />
        {terms && <TermsLine />}
      </>}>
      <Text kind="hero">{title}</Text>
      <Text color="text2">{body}</Text>
      <View style={{ marginTop: 12, gap: 14 }}>
        <PhoneField testID="mobile" label={t.mobile} value={typed} onChangeText={(x) => { setTyped(x); clear(); }} autoFocus={!known} />
        <PasswordField fresh testID="password" label={passwordLabel} hint={t.passwordHint} error={easy ? t.errors.password_too_easy : null} value={password} onChangeText={(x) => { setPassword(x); clear(); }} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => second.current?.focus()} />
        <PasswordField fresh ref={second} testID="confirm-password" label={t.confirmPassword} error={differ ? t.passwordsDiffer : null} value={again} onChangeText={(x) => { setAgain(x); clear(); }} onFocus={() => setLeft(false)} onBlur={() => setLeft(true)} returnKeyType="done" onSubmitEditing={() => void next()} />
        <ErrorNote>{error}</ErrorNote>
      </View>
    </Screen>
  );
}
