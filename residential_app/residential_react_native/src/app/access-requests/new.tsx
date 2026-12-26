import { router } from 'expo-router';
import { useState } from 'react';
import { Keyboard, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useAction, useGet, useMe } from '@/lib/data';
import { addDays, useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { ios } from '@/lib/theme';
import type { DocumentKind } from '@/lib/types';
import { Button, Chip, ErrorNote, Group, Row, SectionTitle } from '@/ui/basics';
import { DayPicker } from '@/ui/day-picker';
import { Field, Segments, SwitchRow } from '@/ui/form';
import { CloseButton } from '@/ui/header';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { DocumentRow } from '@/features/document-row';

export default function NewAccessRequest() {
  const t = useT();
  const f = useFormat();
  const { data: me } = useMe();
  const compounds = useGet<{ compounds: { id: number; name: string }[] }>('/v1/compounds');
  const [compound, setCompound] = useState<number>();
  const [unit, setUnit] = useState('');
  const [role, setRole] = useState<'owner' | 'tenant'>('owner');
  const [name, setName] = useState(me?.units[0]?.full_name ?? '');
  const [ends, setEnds] = useState<string>();
  const [picking, setPicking] = useState(false);
  const [notify, setNotify] = useState(true);
  const [files, setFiles] = useState<Partial<Record<DocumentKind, { id: number; name: string }>>>({});
  const { busy, error, run } = useAction();

  const contract: DocumentKind = role === 'owner' ? 'ownership_contract' : 'rental_contract';
  const kinds: DocumentKind[] = [contract, 'id_card_front', 'id_card_back'];
  const ready = compound && unit.trim() && name.trim().length >= 2 && files[contract] && files.id_card_front && (role === 'owner' || ends);
  async function send() {
    const sent = await run(() => api.post<{ id: number }>('/v1/access-requests', {
      role, compound_id: compound, unit_number: unit.trim(), full_name: name.trim(), notify_on_approval: notify,
      ...(role === 'tenant' && { rental_ends_on: ends }), documents: kinds.flatMap((kind) => (files[kind] ? [{ file_id: files[kind].id, kind }] : [])),
    }));
    if (!sent) return;
    void refresh('/v1/access-requests');
    router.replace(`/access-requests/${sent.value.id}`);
  }
  return (
    <Screen footer={<><ErrorNote>{error}</ErrorNote><Button testID="send" label={t.sendForReview} onPress={send} busy={busy} disabled={!ready} /></>}>
      <CloseButton />
      <Load of={compounds}>
        {({ compounds }) => (
          <View>
            <SectionTitle>{t.chooseCompound}</SectionTitle>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {compounds.map((x) => <Chip key={x.id} testID={`compound-${x.id}`} label={x.name} on={x.id === compound} onPress={() => setCompound(x.id)} />)}
            </View>
          </View>
        )}
      </Load>
      <Field testID="unit" label={t.apartmentNumber} hint={t.apartmentNumberHint} value={unit} onChangeText={setUnit} maxLength={40} autoCapitalize="characters" autoCorrect={false} />
      <View><SectionTitle>{t.iAm}</SectionTitle><Segments testID="role" options={[{ id: 'owner', label: t.owner }, { id: 'tenant', label: t.tenant }]} value={role} onChange={setRole} /></View>
      <Field testID="name" label={t.fullName} hint={t.fullNameHint} value={name} onChangeText={setName} maxLength={100} textContentType="name" autoComplete="name" />
      {role === 'tenant' && (
        <>
          <Group><Row icon="calendar" title={t.rentalEnds} value={ends ? f.longDate(ends) : t.pickDate} onPress={() => { Keyboard.dismiss(); if (!ends) setEnds(addDays(f.today, 365)); setPicking(!picking); }} /></Group>
          {picking && <DayPicker value={ends ?? f.today} min={f.today} onPick={(d) => { setEnds(d); if (ios) setPicking(false); }} onClose={() => setPicking(false)} />}
        </>
      )}
      <View style={{ gap: 8 }}>
        <Group title={t.documents}>
          {kinds.map((kind) => <DocumentRow key={kind} title={t[kind] + (kind === 'id_card_back' ? ` (${t.optional})` : '')} done={files[kind]?.name} onUploaded={(id, name) => setFiles((x) => ({ ...x, [kind]: { id, name } }))} />)}
        </Group>
        <Text kind="small" style={{ marginHorizontal: 16 }}>{t.documentsHint}</Text>
      </View>
      <Group><SwitchRow label={t.notifyApproved} value={notify} onChange={setNotify} /></Group>
    </Screen>
  );
}
