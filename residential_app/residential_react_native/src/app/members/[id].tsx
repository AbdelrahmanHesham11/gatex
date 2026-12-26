import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useAction, useGet, useHome } from '@/lib/data';
import { firstName, useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { relationships, type Household, type Member, type MemberChange, type MemberRequest, type Relationship } from '@/lib/types';
import { ask, choose, say } from '@/ui/ask';
import { Avatar, Button, Card, Empty, ErrorNote, Group, Row } from '@/ui/basics';
import { Field, SwitchRow } from '@/ui/form';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { ChangeNote } from '@/features/change-note';

export default function MemberScreen() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { home, id: unitId } = useHome();
  const household = useGet<Household>(home && home.role !== 'household' ? `/v1/units/${unitId}/members` : null);
  if (home?.role === 'household') return <Screen><Empty icon="lock" title={t.onlyOwner} /></Screen>;
  return (
    <Load of={household}>
      {({ members, requests }) => {
        const member = members.find((m) => m.id === Number(id) && m.role === 'household');
        if (member) return <Details key={member.id} m={member} requests={requests.filter((r) => r.member_id === member.id)} />;
        const refused = requests.find((r) => r.member_id === Number(id));
        return <Screen>{refused?.status === 'rejected' ? <Refused r={refused} /> : <Empty icon="person" title={t.errors.member_not_active} />}</Screen>;
      }}
    </Load>
  );
}

function Refused({ r }: { r: MemberRequest }) {
  const t = useT();
  const f = useFormat();
  return <Empty icon="error" title={t.statusRejected} body={f.pick(r, 'reason')} action={{ label: t.addMember, onPress: () => router.replace('/members/new') }} />;
}

function Details({ m, requests }: { m: Member; requests: MemberRequest[] }) {
  const t = useT();
  const f = useFormat();
  const { busy, error, run } = useAction();
  const [name, setName] = useState(m.full_name);
  const [email, setEmail] = useState(m.email ?? '');
  const last = (kind: MemberChange) => requests.find((r) => r.kind === kind);
  const waiting = (kind: MemberChange) => last(kind)?.status === 'waiting';
  const pending = m.status === 'waiting';
  const guest = firstName(m.full_name);
  const newName = name.trim() !== m.full_name && name.trim().length >= 2 && !waiting('name');
  const newEmail = email.trim() !== (m.email ?? '') && !waiting('email');

  const change = (body: object) => api.post(`/v1/members/${m.id}/changes`, body);
  const send = async (work: () => Promise<unknown>) => { const sent = await run(work); await refresh('/v1/units'); if (sent) say(t.sentForApproval); };
  const note = (kind: MemberChange, what: (r: MemberRequest) => string) => {
    const r = last(kind);
    return r && <ChangeNote change={r} what={what(r)} cancel={async () => { await api.post(`/v1/household-requests/${r.id}/cancel`); await refresh('/v1/units'); if (kind === 'new_member') router.back(); }} />;
  };
  async function remove() {
    if (!(await ask({ title: t.removeMemberAsk(guest), body: t.removeMemberBody, yes: t.remove, no: t.cancel, danger: true }))) return;
    if (!(await run(() => api.delete(`/v1/members/${m.id}`)))) return;
    router.back();
    await refresh('/v1/units');
    say(t.removed(guest));
  }
  async function relation() {
    const next = await choose<Relationship>(t.relationship, relationships.map((r) => ({ id: r, label: t[r], icon: r === m.relationship ? 'check' : 'person' })), t.cancel);
    if (next && next !== m.relationship) await send(() => change({ kind: 'relationship', value: next }));
  }
  return (
    <Screen
      onRefresh={() => refresh('/v1/units')}
      footer={newName || newEmail ? <Button testID="send-changes" label={t.sendForApproval} busy={busy} onPress={() => void send(async () => {
        if (newName) await change({ kind: 'name', value: name.trim() });
        if (newEmail) await change({ kind: 'email', value: email.trim() || null });
        setName(m.full_name); setEmail(m.email ?? '');
      })} /> : undefined}>
      <View style={styles.top}>
        <Avatar name={m.full_name} photo={m.photo_file_id} size={64} />
        <View style={{ flex: 1 }}><Text kind="title">{m.full_name}</Text><Text kind="sub">{m.relationship && t[m.relationship]}</Text></View>
      </View>
      <ErrorNote>{error}</ErrorNote>
      {note('new_member', () => t.memberSentBody(guest))}
      {!pending && m.invite_url && (
        <Card style={{ gap: 10 }}>
          <Text kind="strong">{t.inviteTitle}</Text>
          <Text kind="sub">{t.inviteBody(guest)}</Text>
          <View style={styles.links}>
            <Button testID="share-link" small icon="share" label={t.shareLink} onPress={() => void Share.share({ message: m.invite_url! }).catch(() => {})} />
            <Button testID="copy-link" small kind="tonal" icon="copy" label={t.copyLink} onPress={() => void Clipboard.setStringAsync(m.invite_url!).then(() => say(t.copied))} />
          </View>
        </Card>
      )}
      {!pending && (
        <>
          <Field testID="name" label={t.fullName} value={name} onChangeText={setName} maxLength={100} editable={!waiting('name')} />
          {note('name', (r) => t.newValue(r.new_value ?? ''))}
          <Field testID="email" label={`${t.email} (${t.optional})`} value={email} onChangeText={setEmail} maxLength={200} editable={!waiting('email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
          {note('email', (r) => (r.new_value ? t.newValue(r.new_value) : t.removeValue))}
          <Group>
            <Row icon="phone" title={t.mobile} sub={m.contract_mobile ? f.mobile(m.contract_mobile) : undefined} value={waiting('mobile') ? undefined : t.change} onPress={waiting('mobile') ? undefined : () => router.push({ pathname: '/change-number', params: { member: m.id } })} />
            <Row testID="relationship" icon="people" title={t.relationship} sub={m.relationship ? t[m.relationship] : undefined} value={waiting('relationship') ? undefined : t.change} onPress={waiting('relationship') ? undefined : () => void relation()} />
            <SwitchRow testID="can-pass" label={t.canCreatePasses} disabled={waiting('pass_access') || busy} value={waiting('pass_access') ? !!last('pass_access')!.new_can_create_passes : m.can_create_passes} onChange={(on) => void send(() => change({ kind: 'pass_access', can_create_passes: on }))} />
          </Group>
          {note('mobile', (r) => t.newValue(f.mobile(r.new_value ?? '')))}
          {note('relationship', (r) => t.newValue(r.new_value ? t[r.new_value as Relationship] : ''))}
          {note('pass_access', (r) => t.newValue(r.new_can_create_passes ? t.tagPasses : t.tagIdOnly))}
          <Text kind="sub">{t.managementChecks}</Text>
          <Button testID="remove-member" kind="dangerText" label={t.removeMember} onPress={() => void remove()} />
        </>
      )}
    </Screen>
  );
}
const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
