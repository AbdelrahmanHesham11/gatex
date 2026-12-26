import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useAction, useGet, useHome } from '@/lib/data';
import { addDays, useFormat, weekday } from '@/lib/format';
import { useT } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import type { Booking, Facility } from '@/lib/types';
import { Button, Empty, ErrorNote, Group, RoundButton } from '@/ui/basics';
import { Icon, type IconName } from '@/ui/icon';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { FacilityPicture, useSharing } from '@/features/facility';
import { SlotPicker } from '@/features/slot-picker';

export default function NewBooking() {
  const t = useT();
  const { facility: wanted } = useLocalSearchParams<{ facility: string }>();
  const { id } = useHome();
  const list = useGet<{ facilities: Facility[] }>(`/v1/facilities?unit_id=${id}`);
  return (
    <Load of={list}>
      {({ facilities }) => {
        const facility = facilities.find((x) => x.id === Number(wanted));
        return facility ? <Book facility={facility} /> : <Empty icon="calendar" title={t.errors.not_found} />;
      }}
    </Load>
  );
}

function Book({ facility }: { facility: Facility }) {
  const t = useT();
  const { id, timezone } = useHome();
  const f = useFormat(timezone);
  // Starts on the first day it is open
  const [day, setDay] = useState(() => Array.from({ length: facility.book_days_ahead + 1 }, (_, i) => addDays(f.today, i)).find((d) => facility.open_weekdays.includes(weekday(d))) ?? f.today);
  const [hour, setHour] = useState<string | null>(null);
  const [people, setPeople] = useState(1);
  const { busy, error, run, clear } = useAction();
  const sharing = useSharing()(facility);
  const count = facility.mode === 'shared' && facility.max_per_booking > 1;

  async function book() {
    const made = await run(() => api.post<Booking>('/v1/bookings', { unit_id: id, facility_id: facility.id, day, start_time: hour, people: count ? people : 1 }));
    void refresh('/v1/facilities', '/v1/bookings');
    if (made) router.replace({ pathname: '/bookings/[id]', params: { id: made.value.id, fresh: '1' } });
    else setHour(null);
  }
  return (
    <Screen
      onRefresh={() => refresh('/v1/facilities')}
      footer={
        <>
          <ErrorNote>{error}</ErrorNote>
          {hour && <Text kind="sub" color="text" center accessibilityLiveRegion="polite">{f.list(f.day(day), f.hours(hour, facility.session_minutes), count && t.peopleCount(people))}</Text>}
          <Button testID="book" label={hour ? t.bookNow : t.pickTime} onPress={() => void book()} busy={busy} disabled={!hour} />
        </>
      }>
      <FacilityPicture facility={facility} style={styles.picture} />
      <View style={{ gap: 10 }}>
        <Text kind="title">{f.pick(facility, 'name')}</Text>
        <View style={styles.facts}>
          <Fact icon="people">{sharing}</Fact>
          {!!facility.max_per_unit_day && <Fact icon="ticket">{t.perDay(facility.max_per_unit_day)}</Fact>}
        </View>
      </View>
      {count && (
        <Group>
          <View style={styles.people}>
            <View style={{ flex: 1 }}>
              <Text kind="strong">{t.people}</Text>
              <Text kind="sub">{t.upTo(facility.max_per_booking)}</Text>
            </View>
            <RoundButton icon="minus" label={t.fewer} onPress={() => setPeople(Math.max(1, people - 1))} />
            <Text kind="strong" center accessibilityLiveRegion="polite" style={{ minWidth: 26 }}>{String(people)}</Text>
            <RoundButton icon="add" label={t.more} onPress={() => { if (people < facility.max_per_booking) { setPeople(people + 1); setHour(null); } }} />
          </View>
        </Group>
      )}
      <SlotPicker facility={facility} unitId={id} timezone={timezone} day={day} hour={hour} people={count ? people : 1} onDay={(d) => { setDay(d); setHour(null); clear(); }} onHour={(h) => { setHour(h); clear(); }} />
    </Screen>
  );
}

function Fact({ icon, children }: { icon: IconName; children: string }) {
  const c = useTheme();
  return <View style={[styles.fact, { backgroundColor: c.selected }]}><Icon name={icon} size={16} color={c.accent} /><Text kind="small" color="text">{children}</Text></View>;
}

const styles = StyleSheet.create({
  picture: { height: 150, borderRadius: 26, borderCurve: 'continuous' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fact: { minHeight: 34, borderRadius: 17, paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 7 },
  people: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
