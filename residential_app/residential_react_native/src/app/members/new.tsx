import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useAction, useHome } from '@/lib/data';
import { firstName } from '@/lib/format';
import { useT } from '@/lib/settings';
import { relationships, type Relationship } from '@/lib/types';
import { say } from '@/ui/ask';
import { Button, Chip, ErrorNote, Group, SectionTitle } from '@/ui/basics';
import { Field, PhoneField, SwitchRow, toMobile } from '@/ui/form';
import { CloseButton } from '@/ui/header';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

export default function NewMember() {
  const t = useT();
  const { id } = useHome();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relationship, setRelationship] = useState<Relationship>('family');
  const [passes, setPasses] = useState(false);
  const { busy, error, run } = useAction();
  const mobile = toMobile(phone);
  async function send() {
    const made = await run(() => api.post(`/v1/units/${id}/members`, { full_name: name.trim(), mobile, relationship, can_create_passes: passes }));
    if (!made) return;
    void refresh('/v1/units');
    say(t.memberSentBody(firstName(name)));
    router.back();
  }
  return (
    <Screen footer={<><ErrorNote>{error}</ErrorNote><Button testID="send-member" label={t.sendForApproval} onPress={send} busy={busy} disabled={name.trim().length < 2 || !mobile} /></>}>
      <CloseButton />
      <Text color="text2">{t.addMemberBody}</Text>
      <Field testID="member-name" label={t.fullName} value={name} onChangeText={setName} maxLength={100} autoFocus autoComplete="off" textContentType="none" />
      <PhoneField testID="member-mobile" label={t.mobile} value={phone} onChangeText={setPhone} autoComplete="off" textContentType="none" />
      <View>
        <SectionTitle>{t.relationship}</SectionTitle>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {relationships.map((r) => <Chip key={r} testID={`rel-${r}`} label={t[r]} on={r === relationship} onPress={() => setRelationship(r)} />)}
        </View>
      </View>
      <Group><SwitchRow testID="can-pass" label={t.canCreatePasses} value={passes} onChange={setPasses} /></Group>
    </Screen>
  );
}
