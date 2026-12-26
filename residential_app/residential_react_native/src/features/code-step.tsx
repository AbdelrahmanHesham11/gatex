import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAction } from '@/lib/data';
import { useT } from '@/lib/settings';
import { Button, ErrorNote } from '@/ui/basics';
import { CodeField } from '@/ui/form';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

/** Turn on once the backend has an SMS company (`sender` in lib/codes.ts there). Until then SMS always fails. */
const smsReady: boolean = false;

/** Enter the 6 digits. Used to sign in, to change a number and to delete the account. */
export function CodeStep({ title, body, action, danger, send, confirm, back }: {
  title: string; body: string; action: string; danger?: boolean; send: (channel: 'whatsapp' | 'sms') => Promise<unknown>; confirm: (code: string) => Promise<unknown>; back?: { label: string; run: () => void };
}) {
  const t = useT();
  const [code, setCode] = useState('');
  const [until, setUntil] = useState(() => Date.now() + 45_000);
  const [now, setNow] = useState(() => Date.now());
  const check = useAction();
  const again = useAction();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));

  async function submit(digits = code) {
    if (digits.length !== 6) return;
    if (!(await check.run(() => confirm(digits)))) setCode('');
  }
  async function resend(channel: 'whatsapp' | 'sms') {
    check.clear();
    if (await again.run(() => send(channel))) { setCode(''); setUntil(Date.now() + 45_000); }
  }
  return (
    <Screen footer={<Button testID="verify" kind={danger ? 'danger' : 'primary'} label={action} onPress={() => void submit()} busy={check.busy} disabled={code.length !== 6} />}>
      <Text kind="hero">{title}</Text>
      <Text color="text2">{body}</Text>
      <View style={{ marginTop: 12, gap: 14 }}>
        <CodeField label={t.code} value={code} wrong={!!check.error && !code} onChange={(x) => { setCode(x); check.clear(); if (x.length === 6 && !danger) void submit(x); }} />
        <ErrorNote>{check.error ?? again.error}</ErrorNote>
        {left > 0
          ? <Text kind="sub">{t.resendIn(`0:${String(left).padStart(2, '0')}`)}</Text>
          : <View style={{ alignItems: 'flex-start' }}>
              <Button small kind="text" label={t.resend} busy={again.busy} onPress={() => void resend('whatsapp')} />
              {smsReady && <Button small kind="text" label={t.resendSms} disabled={again.busy} onPress={() => void resend('sms')} />}
            </View>}
        {back && <View style={{ alignItems: 'flex-start' }}><Button small kind="text" label={back.label} onPress={back.run} /></View>}
      </View>
    </Screen>
  );
}
