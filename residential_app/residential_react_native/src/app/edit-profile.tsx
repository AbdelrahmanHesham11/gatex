import { usePreventRemove } from 'expo-router/react-navigation';
import { router, useNavigation } from 'expo-router';
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useAction, useGet, useHome } from '@/lib/data';
import { upload, type Picked } from '@/lib/files';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { ProfileChange, ProfileField, Unit } from '@/lib/types';
import { ltr } from '@/lib/words';
import { ask, say } from '@/ui/ask';
import { Avatar, Button, ErrorNote, Group, Row } from '@/ui/basics';
import { Field } from '@/ui/form';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { ChangeNote } from '@/features/change-note';
import { usePickFile } from '@/features/pick-file';

export default function EditProfile() {
  const { id } = useHome();
  const unit = useGet<Unit>(`/v1/units/${id}`);
  return <Load of={unit}>{(u) => <Form key={u.id} unit={u} />}</Load>;
}

const looksLikeEmail = (x: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x);

function Form({ unit }: { unit: Unit }) {
  const t = useT();
  const f = useFormat();
  const navigation = useNavigation();
  const pickFile = usePickFile();
  const { me } = unit;
  const path = `/v1/profile-changes?unit_id=${unit.id}`;
  const changes = useGet<{ changes: ProfileChange[] }>(path);
  const [name, setName] = useState(me.full_name);
  const [email, setEmail] = useState(me.email ?? '');
  const [photo, setPhoto] = useState<Picked | 'remove' | null>(null);
  const { busy, error, run } = useAction();

  const last = (field: ProfileField) => changes.data?.changes.find((x) => x.field === field);
  const waiting = (field: ProfileField) => last(field)?.status === 'waiting';
  const newName = !waiting('name') && name.trim() !== me.full_name, newEmail = !waiting('email') && email.trim() !== (me.email ?? '');
  const edited = newName || newEmail || !!photo;
  const nameOk = name.trim().length >= 2, emailOk = !email.trim() || looksLikeEmail(email.trim());

  usePreventRemove(edited && !busy, ({ data }) => {
    void ask({ title: t.unsavedAsk, body: t.unsavedBody, yes: t.discard, no: t.keepEditing, danger: true }).then((yes) => yes && navigation.dispatch(data.action));
  });
  async function send() {
    const sent = await run(async () => {
      // One at a time: what was already sent stays sent when a later one fails
      if (newName) { await api.post('/v1/profile-changes', { field: 'name', unit_id: unit.id, value: name.trim() }); setName(me.full_name); }
      if (newEmail) { await api.post('/v1/profile-changes', { field: 'email', unit_id: unit.id, value: email.trim() || null }); setEmail(me.email ?? ''); }
      if (photo) { await api.post('/v1/profile-changes', { field: 'photo', unit_id: unit.id, file_id: photo === 'remove' ? null : await upload(photo) }); setPhoto(null); }
    });
    await refresh('/v1/profile-changes');
    if (sent) say(t.sentForApproval);
  }
  const note = (field: ProfileField) => {
    const x = last(field);
    if (!x || (x.status === 'rejected' && { name: newName, email: newEmail, photo: !!photo, mobile: false }[field])) return null;
    const what = field === 'photo' ? (x.new_file_id ? t.newPhotoSent : t.removeValue) : x.new_value ? t.newValue(field === 'mobile' ? f.mobile(x.new_value) : x.new_value) : t.removeValue;
    return <ChangeNote change={x} what={what} cancel={async () => { await api.post(`/v1/profile-changes/${x.id}/cancel`); await refresh('/v1/profile-changes'); }} />;
  };
  return (
    <Screen
      onRefresh={() => refresh('/v1/profile-changes', '/v1/units')}
      footer={<><ErrorNote>{error}</ErrorNote><Button testID="send-changes" label={t.sendForApproval} onPress={send} busy={busy} disabled={!edited || !nameOk || !emailOk} /></>}>
      <Text kind="sub">{t.managementChecks}</Text>
      <View style={styles.photo}>
        <View>
          <Avatar name={me.full_name} photo={photo === 'remove' ? null : me.photo_file_id} size={84} />
          {photo && photo !== 'remove' && <Image source={photo.uri} style={[StyleSheet.absoluteFill, { borderRadius: 42 }]} />}
        </View>
        <Button
          testID="change-photo" small kind="tonal" icon="camera" label={t.profilePhoto} disabled={waiting('photo')}
          onPress={() => void pickFile(t.profilePhoto, { square: true, remove: !!me.photo_file_id }).then((p) => p && setPhoto(p))}
        />
      </View>
      {note('photo')}
      <Field testID="name" label={t.fullName} value={name} onChangeText={setName} maxLength={100} editable={!waiting('name')} autoComplete="name" textContentType="name" error={nameOk ? null : t.errors.not_valid} />
      {note('name')}
      <Field testID="email" label={`${t.email} (${t.optional})`} value={email} onChangeText={setEmail} maxLength={200} editable={!waiting('email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" placeholder="name@example.com" error={emailOk ? null : t.errors.not_valid} />
      {note('email')}
      <Group>
        <Row testID="change-number" icon="phone" title={t.mobile} sub={f.mobile(me.contract_mobile)} value={waiting('mobile') ? undefined : t.change} onPress={waiting('mobile') ? undefined : () => router.push('/change-number')} />
        <Row icon="lock" title={f.list(ltr(unit.number), t[me.role])} sub={t.onlyManagement} />
      </Group>
      {note('mobile')}
    </Screen>
  );
}
const styles = StyleSheet.create({ photo: { flexDirection: 'row', alignItems: 'center', gap: 16 } });
