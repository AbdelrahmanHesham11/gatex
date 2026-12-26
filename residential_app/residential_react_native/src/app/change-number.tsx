import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api } from '@/lib/api';
import { refresh, useAction, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { Household } from '@/lib/types';
import { say } from '@/ui/ask';
import { Button, ErrorNote } from '@/ui/basics';
import { PhoneField, toMobile } from '@/ui/form';
import { CloseButton } from '@/ui/header';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { CodeStep } from '@/features/code-step';

/** My own contact number, or a household member's when `member` is given. */
export default function ChangeNumber() {
  const t = useT();
  const f = useFormat();
  const { member } = useLocalSearchParams<{ member?: string }>();
  const { id, unit } = useHome();
  const household = useGet<Household>(member ? `/v1/units/${id}/members` : null);
  const current = member ? household.data?.members.find((m) => m.id === Number(member))?.contract_mobile : unit?.me.contract_mobile;
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState(false);
  const { busy, error, run, clear } = useAction();
  const mobile = toMobile(typed);
  const send = (channel: 'whatsapp' | 'sms') => api.post('/v1/me/code', { use: 'contact_number', mobile, channel });

  if (asked && mobile) {
    return (
      <>
        <CloseButton />
        <CodeStep
          title={t.codeTitle} body={t.codeBody(f.mobile(mobile))} action={t.sendForApproval} send={send}
          confirm={async (code) => {
            await (member ? api.post(`/v1/members/${member}/changes`, { kind: 'mobile', value: mobile, code }) : api.post('/v1/profile-changes', { field: 'mobile', unit_id: id, value: mobile, code }));
            await refresh('/v1/profile-changes', '/v1/units');
            say(t.sentForApproval);
            router.back();
          }}
        />
      </>
    );
  }
  return (
    <Screen footer={<><ErrorNote>{error}</ErrorNote><Button testID="send-code" label={t.sendCode} busy={busy} disabled={!mobile || mobile === current} onPress={async () => { if (await run(() => send('whatsapp'))) setAsked(true); }} /></>}>
      <CloseButton />
      <Text color="text2">{t.changeMobileBody}</Text>
      <PhoneField testID="new-mobile" label={t.newMobile} value={typed} onChangeText={(x) => { setTyped(x); clear(); }} autoFocus autoComplete="off" hint={current ? t.currentNumber(f.mobile(current)) : undefined} />
      {!member && <Text kind="sub">{t.contactNote}</Text>}
    </Screen>
  );
}
