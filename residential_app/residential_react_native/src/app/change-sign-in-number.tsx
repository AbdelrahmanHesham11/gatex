import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useGet, useMe } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { session } from '@/lib/session';
import { useT } from '@/lib/settings';
import type { NumberChange } from '@/lib/types';
import { say } from '@/ui/ask';
import { Button, ErrorNote, Note } from '@/ui/basics';
import { PhoneField, toMobile } from '@/ui/form';
import { CloseButton } from '@/ui/header';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { CodeStep } from '@/features/code-step';

/** The number I sign in with. It needs a code sent to the current one. */
export default function ChangeSignInNumber() {
  const t = useT();
  const f = useFormat();
  const { data: me } = useMe();
  const { data: open } = useGet<{ change: NumberChange | null }>('/v1/me/sign-in-number');
  const [asked, setAsked] = useState(false);
  const [typed, setTyped] = useState('');
  const [again, setAgain] = useState('');
  const { busy, error, run, clear } = useAction();
  const mobile = toMobile(typed), repeated = toMobile(again);
  const checking = open?.change ?? null; // management is already looking at one
  const send = (channel: 'whatsapp' | 'sms') => api.post('/v1/me/code', { use: 'old_sign_in_number', channel });

  if (!me) return null;
  if (asked && mobile) {
    return (
      <>
        <CloseButton />
        <CodeStep
          title={t.codeTitle} body={t.codeBody(f.mobile(me.mobile))} action={t.changeNumber} send={send}
          confirm={async (code) => {
            await api.post('/v1/me/sign-in-number', { method: 'old_code', new_mobile: mobile, code });
            session.end(); // the server has signed every phone out
            say(t.signInNumberChanged(mobile));
          }}
        />
      </>
    );
  }
  return (
    <Screen
      footer={<>
        <ErrorNote>{error}</ErrorNote>
        <Button testID="send-code" label={t.sendCode} busy={busy} disabled={!mobile || mobile !== repeated || mobile === me.mobile || !!checking} onPress={async () => { if (await run(() => send('whatsapp'))) setAsked(true); }} />
      </>}>
      <CloseButton />
      {checking && (
        <Note tone="amber" icon="clock" title={t.signInNumberTitle} action={<Button small kind="tonal" label={t.stopIt} onPress={() => router.push(`/login-changes/${checking.id}`)} />}>
          {t.signInNumberAsked(f.mobile(checking.new_mobile))}
        </Note>
      )}
      <Text color="text2">{t.changeSignInBody}</Text>
      <PhoneField testID="new-mobile" label={t.newMobile} value={typed} onChangeText={(x) => { setTyped(x); clear(); }} autoFocus autoComplete="off" hint={t.currentNumber(f.mobile(me.mobile))} />
      {/* No code goes to the new number, so a typing mistake would lock the person out */}
      <PhoneField testID="new-mobile-again" label={t.newMobileAgain} value={again} onChangeText={(x) => { setAgain(x); clear(); }} autoComplete="off" error={repeated && mobile !== repeated ? t.numbersDiffer : null} />
      <Text kind="sub">{t.changeSignInAfter}</Text>
    </Screen>
  );
}
