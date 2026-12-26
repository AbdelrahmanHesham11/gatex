import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useMe } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { session } from '@/lib/session';
import { useT } from '@/lib/settings';
import { Button, ErrorNote } from '@/ui/basics';
import { CloseButton } from '@/ui/header';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { CodeStep } from '@/features/code-step';

export default function DeleteAccount() {
  const t = useT();
  const f = useFormat();
  const { data: me } = useMe();
  const [asked, setAsked] = useState(false);
  const { busy, error, run } = useAction();
  const send = (channel: 'whatsapp' | 'sms') => api.post('/v1/me/code', { use: 'delete_account', channel });
  if (asked && me) {
    return (
      <>
        <CloseButton />
        <CodeStep danger title={t.codeTitle} body={t.codeBody(f.mobile(me.mobile))} action={t.deleteForever} send={send} confirm={async (code) => { await api.delete('/v1/me', { code }); session.end(); }} />
      </>
    );
  }
  return (
    <Screen footer={<><ErrorNote>{error}</ErrorNote><Button testID="send-code" kind="danger" label={t.sendCode} busy={busy} onPress={async () => { if (await run(() => send('whatsapp'))) setAsked(true); }} /></>}>
      <CloseButton />
      <Text kind="title">{t.deleteTitle}</Text>
      <Text color="text2">{t.deleteBody}</Text>
    </Screen>
  );
}
