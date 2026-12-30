import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useErrorText, useGet, useMe } from '@/lib/data';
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

/** The number I sign in with. It needs a code sent to the new one, so that it can't go to a stranger, and then one to the current one. */
export default function ChangeSignInNumber() {
  const t = useT();
  const f = useFormat();
  const { data: me } = useMe();
  const { data: open } = useGet<{ change: NumberChange | null }>('/v1/me/sign-in-number');
  const [step, setStep] = useState<'form' | 'new' | 'current'>('form');
  const [proof, setProof] = useState('');
  const [typed, setTyped] = useState('');
  const { busy, error, run, clear } = useAction();
  const errorText = useErrorText();
  const mobile = toMobile(typed);
  const checking = open?.change ?? null; // management is already looking at one
  const sendNew = (channel: 'whatsapp' | 'sms') => api.post('/v1/me/code', { use: 'new_sign_in_number', mobile, channel });
  const sendCurrent = (channel: 'whatsapp' | 'sms') => api.post('/v1/me/code', { use: 'old_sign_in_number', channel });
  const back = { label: t.otherNumber, run: () => setStep('form') };

  if (!me) return null;
  if (step === 'new' && mobile) {
    return (
      <>
        <CloseButton />
        <CodeStep
          key="new" title={t.newNumberCode} body={t.codeBody(f.mobile(mobile))} action={t.verify} send={sendNew} back={back}
          confirm={async (code) => {
            setProof((await api.post<{ proof: string }>('/v1/me/sign-in-number', { method: 'new_code', new_mobile: mobile, code })).proof);
            // The code above is used up, so go on even when this one can't be sent yet. The next step can send it again.
            await sendCurrent('whatsapp').catch((e) => say(errorText(e)));
            setStep('current');
          }}
        />
      </>
    );
  }
  if (step === 'current' && mobile) {
    return (
      <>
        <CloseButton />
        <CodeStep
          key="current" title={t.currentNumberCode} body={t.codeBody(f.mobile(me.mobile))} action={t.changeNumber} send={sendCurrent} back={back}
          confirm={async (code) => {
            await api.post('/v1/me/sign-in-number', { method: 'old_code', new_mobile: mobile, proof, code });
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
        <Button testID="send-code" label={t.sendCode} busy={busy} disabled={!mobile || mobile === me.mobile || !!checking} onPress={async () => { if (await run(() => sendNew('whatsapp'))) setStep('new'); }} />
      </>}>
      <CloseButton />
      {checking && (
        <Note tone="amber" icon="clock" title={t.signInNumberTitle} action={<Button small kind="tonal" label={t.stopIt} onPress={() => router.push(`/login-changes/${checking.id}`)} />}>
          {t.signInNumberAsked(f.mobile(checking.new_mobile))}
        </Note>
      )}
      <Text color="text2">{t.changeSignInBody}</Text>
      <PhoneField testID="new-mobile" label={t.newMobile} value={typed} onChangeText={(x) => { setTyped(x); clear(); }} autoFocus autoComplete="off" hint={t.currentNumber(f.mobile(me.mobile))} />
      <Text kind="sub">{t.changeSignInAfter}</Text>
    </Screen>
  );
}
