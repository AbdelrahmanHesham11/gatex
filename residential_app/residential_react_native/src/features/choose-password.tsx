import { useRef, useState, type ComponentRef } from 'react';
import { View, type TextInput } from 'react-native';
import { api, keepTokens, type Tokens } from '@/lib/api';
import { useAction } from '@/lib/data';
import { maskMobile } from '@/lib/format';
import { isEasy } from '@/lib/password';
import { useSettings } from '@/lib/settings';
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
  const second = useRef<ComponentRef<typeof TextInput>>(null);
  const mobile = toMobile(typed);
  const differ = again.length > 0 && password !== again && (left || again.length >= password.length);
  const easy = password.length >= 8 && isEasy(password, mobile ?? '');
  const ready = !!mobile && password.length >= 8 && !easy && password === again;
  const send = (channel: 'whatsapp' | 'sms') => api.open('/v1/auth/code', { mobile, channel, language });

  async function next() {
    if (ready && (await run(() => send('whatsapp')))) setStep('code');
  }
  if (step === 'code' && mobile) {
    return (
      <CodeStep
        title={t.codeTitle} body={t.codeBody(maskMobile(mobile))} action={t.verify} send={send} back={{ label: t.changeDetails, run: () => setStep('form') }}
        confirm={async (code) => {
          keepTokens(await api.open<Tokens>('/v1/auth/register', { mobile, code, password, client: 'app', language }));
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
