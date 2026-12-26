import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { refresh, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { brown, useTheme } from '@/lib/theme';
import type { Booking, Facility } from '@/lib/types';
import { Empty, Touch } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { isOver, useNow } from '@/features/booking';
import { FacilityPicture, useSharing, useToday } from '@/features/facility';

export default function Facilities() {
  const t = useT();
  const { id } = useHome();
  const now = useNow();
  const facilities = useGet<{ facilities: Facility[] }>(`/v1/facilities?unit_id=${id}`);
  return (
    <Screen tab onRefresh={() => refresh('/v1/facilities', '/v1/bookings')}>
      <NextBooking now={now} />
      <View style={styles.between}>
        <Text kind="heading">{t.bookPlace}</Text>
        <Touch testID="all-bookings" onPress={() => router.push('/bookings')} hitSlop={8} style={styles.link}><Text kind="sub" color="accent" style={styles.bold}>{t.yourBookings}</Text></Touch>
      </View>
      <Load of={facilities}>
        {({ facilities }) => (facilities.length
          ? facilities.map((x) => <FacilityCard key={x.id} facility={x} now={now} />)
          : <Empty icon="pool" title={t.noFacilities} body={t.noFacilitiesBody} />)}
      </Load>
    </Screen>
  );
}

/** Only there when something is booked. */
function NextBooking({ now }: { now: number }) {
  const t = useT();
  const { id, timezone } = useHome();
  const f = useFormat(timezone);
  const { data } = useGet<{ bookings: Booking[] }>(`/v1/bookings?unit_id=${id}`);
  const next = data?.bookings.filter((b) => !isOver(b, timezone, now)).sort((a, b) => (a.day + a.start_time).localeCompare(b.day + b.start_time))[0];
  if (!next) return null;
  const name = f.pick(next, 'name'), when = f.list(f.day(next.day), f.hours(next.start_time, next.minutes));
  return (
    <Touch testID={`booking-${next.id}`} accessibilityLabel={f.list(t.nextBooking, name, when)} onPress={() => router.push(`/bookings/${next.id}`)} style={styles.next}>
      <View style={styles.date}>
        <Text kind="tag" color={brown.text2} maxFontSizeMultiplier={1.2}>{f.month(next.day)}</Text>
        <Text kind="title" color={brown.text} accessibilityRole="text" maxFontSizeMultiplier={1.2}>{f.monthDay(next.day)}</Text>
      </View>
      <View style={styles.fill}>
        <Text kind="tag" color={brown.text2}>{t.nextBooking}</Text>
        <Text kind="heading" color={brown.text} accessibilityRole="text" numberOfLines={1}>{name}</Text>
        <Text kind="sub" color={brown.text2}>{when}</Text>
      </View>
      <Icon name="chevron" size={16} color={brown.text2} bold />
    </Touch>
  );
}

function FacilityCard({ facility, now }: { facility: Facility; now: number }) {
  const c = useTheme();
  const { id, timezone } = useHome();
  const f = useFormat(timezone);
  const today = useToday(facility, id, timezone, now);
  const sharing = useSharing()(facility);
  const name = f.pick(facility, 'name');
  return (
    <Touch
      testID={`facility-${facility.id}`} accessibilityLabel={f.list(name, sharing, today?.text)}
      onPress={() => router.push({ pathname: '/bookings/new', params: { facility: facility.id } })} style={[styles.card, { backgroundColor: c.card, borderColor: c.line }]}>
      <FacilityPicture facility={facility} />
      {today && (
        <View style={[styles.today, { backgroundColor: c.card }]}>
          <View style={[styles.dot, { backgroundColor: today.free ? c.green : c.disabled }]} />
          <Text kind="tag" color={today.free ? 'green' : 'text2'}>{today.text}</Text>
        </View>
      )}
      <View style={styles.about}>
        <View style={styles.fill}>
          <Text kind="heading" accessibilityRole="text">{name}</Text>
          <Text kind="sub">{sharing}</Text>
        </View>
        <View style={[styles.go, { backgroundColor: c.primary }]}><Icon name="chevron" size={15} color={c.onPrimary} bold /></View>
      </View>
    </Touch>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 2 },
  bold: { fontWeight: '600' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  link: { minHeight: 40, justifyContent: 'center', borderRadius: 8 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 26, borderCurve: 'continuous', backgroundColor: brown.bg },
  date: { minWidth: 62, minHeight: 70, paddingHorizontal: 8, borderRadius: 18, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: brown.soft },
  card: { borderRadius: 26, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth },
  today: { position: 'absolute', top: 92, start: 12, minHeight: 28, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  about: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  go: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
