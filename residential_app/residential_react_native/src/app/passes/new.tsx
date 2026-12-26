import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Keyboard, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useAction, useGet, useHome } from '@/lib/data';
import { addDays, useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { Pass } from '@/lib/types';
import { Button, Chip, ErrorNote, SectionTitle } from '@/ui/basics';
import { DayPicker } from '@/ui/day-picker';
import { Field, PhoneField, toMobile } from '@/ui/form';
import { CloseButton } from '@/ui/header';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

export default function NewPass() {
  const t = useT();
  const again = useLocalSearchParams<{ name?: string; mobile?: string }>();
  const { id, timezone } = useHome();
  const f = useFormat(timezone);
  const [name, setName] = useState(again.name ?? '');
  const [phone, setPhone] = useState((again.mobile ?? '').replace('+20', ''));
  const [day, setDay] = useState(f.today);
  const [picking, setPicking] = useState(false);
  const left = useGet<{ limit: number; used: number; left: number }>(`/v1/passes/left?unit_id=${id}&day=${day}`);
  const { busy, error, run, clear } = useAction();

  const tomorrow = addDays(f.today, 1);
  const other = day !== f.today && day !== tomorrow;
  // Kept as it was when it came from an older pass
  const mobile = phone.trim() ? (toMobile(phone) ?? (again.mobile && phone === again.mobile ? again.mobile : null)) : undefined;
  const ready = name.trim().length >= 2 && mobile !== null && left.data?.left !== 0;

  async function create() {
    const made = await run(() => api.post<Pass>('/v1/passes', { unit_id: id, guest_name: name.trim(), guest_mobile: mobile ?? undefined, visit_date: day }));
    if (!made) return;
    void refresh('/v1/passes');
    router.replace(`/passes/${made.value.id}`);
  }
  const pick = (d: string) => { setDay(d); clear(); };
  return (
    <Screen footer={<><ErrorNote>{error}</ErrorNote><Button testID="create-pass" label={t.createPass} onPress={create} busy={busy} disabled={!ready} /></>}>
      <CloseButton />
      <Field testID="guest-name" label={t.guestName} hint={t.guestNameHint} value={name} onChangeText={setName} maxLength={100} autoFocus={!again.name} autoComplete="off" textContentType="none" returnKeyType="next" />
      <PhoneField testID="guest-mobile" label={t.guestMobile} value={phone} onChangeText={setPhone} autoComplete="off" textContentType="none" error={mobile === null && phone.length >= 11 ? t.errors.not_valid : null} />
      <View>
        <SectionTitle>{t.when}</SectionTitle>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip testID="today" label={t.today} on={day === f.today} onPress={() => { pick(f.today); setPicking(false); }} />
          <Chip testID="tomorrow" label={t.tomorrow} on={day === tomorrow} onPress={() => { pick(tomorrow); setPicking(false); }} />
          <Chip testID="pick-date" icon="calendar" label={other ? f.date(day) : t.pickDate} on={other} onPress={() => { Keyboard.dismiss(); setPicking(!picking); }} />
        </View>
      </View>
      {picking && <DayPicker value={day} min={f.today} max={addDays(f.today, 30)} onPick={pick} onClose={() => setPicking(false)} />}
      {left.data && <Text kind="sub" color={left.data.left ? 'text2' : 'red'} style={{ marginHorizontal: 4 }}>{left.data.left ? t.passesLeft(left.data.left) : t.noneLeft}</Text>}
    </Screen>
  );
}
