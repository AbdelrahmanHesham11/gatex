import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useAction, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { paper, useTheme } from '@/lib/theme';
import type { Booking, MyUnit } from '@/lib/types';
import { ltr } from '@/lib/words';
import { ask } from '@/ui/ask';
import { Button, Empty, ErrorNote } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { isOver, startsAt, useBooking, useNow } from '@/features/booking';

export default function BookingScreen() {
  const t = useT();
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const found = useBooking(Number(id));
  return <Load of={found}>{(x) => (x ? <Ticket b={x.booking} home={x.home} fresh={!!fresh} /> : <Empty icon="calendar" title={t.errors.not_found} />)}</Load>;
}

function Ticket({ b, home, fresh }: { b: Booking; home: MyUnit; fresh: boolean }) {
  const t = useT();
  const c = useTheme();
  const { timezone } = useHome();
  const f = useFormat(timezone);
  const { busy, error, run } = useAction();
  const now = useNow();
  const over = isOver(b, timezone, now), cancelled = b.status === 'cancelled';
  const late = startsAt(b, timezone) - now < 2 * 3_600_000;
  const name = f.pick(b, 'name'), when = f.list(f.day(b.day), f.hours(b.start_time, b.minutes));

  async function cancel() {
    if (!(await ask({ title: t.cancelBookingAsk, body: f.list(name, when), yes: t.cancelBooking, no: t.keepIt, danger: true }))) return;
    if (await run(() => api.post(`/v1/bookings/${b.id}/cancel`))) await refresh('/v1/bookings', '/v1/facilities');
  }
  const lines: [string, string][] = [
    [t.date, f.day(b.day)], [t.time, f.hours(b.start_time, b.minutes)], ...(b.people > 1 ? [[t.people, String(b.people)] as [string, string]] : []),
    [t.apartment, ltr(home.number)], [t.bookingNo, ltr(`#BK-${b.booking_no}`)],
  ];
  return (
    <Screen
      onRefresh={() => refresh('/v1/bookings')}
      footer={!over && !late ? <>
        <ErrorNote>{error}</ErrorNote>
        <Button testID="change-time" kind={fresh ? 'tonal' : 'primary'} label={t.changeTime} onPress={() => router.push({ pathname: '/bookings/change', params: { id: b.id } })} />
        <Button testID="cancel-booking" kind="dangerText" label={t.cancelBooking} onPress={() => void cancel()} busy={busy} />
      </> : undefined}>
      {fresh && !cancelled && (
        <View style={{ alignItems: 'center', gap: 8, paddingTop: 8 }}>
          <View style={[styles.mark, { backgroundColor: c.greenSoft }]}><Icon name="check" size={32} color={c.green} bold /></View>
          <Text kind="title" center>{t.bookedTitle}</Text>
          <Text color="text2" center>{t.bookedBody}</Text>
        </View>
      )}
      <View style={styles.ticket}>
        <View style={styles.head}>
          <Text kind="title" color={paper.text} style={{ flex: 1 }}>{name}</Text>
          <Text kind="tag" color={cancelled ? '#A33A2A' : '#2F6B40'}>{cancelled ? t.statusCancelled : over ? t.completed : t.confirmed}</Text>
        </View>
        <View style={styles.tear} />
        {lines.map(([k, v]) => <View key={k} accessible style={styles.line}><Text color={paper.text2}>{k}</Text><Text kind="strong" color={paper.text}>{v}</Text></View>)}
      </View>
      {cancelled ? <Text kind="sub" center>{f.pick(b, 'reason') || t.bookingCancelled}</Text> : !over && <Text kind="sub" center>{late ? t.tooLateRule : t.changeRule}</Text>}
    </Screen>
  );
}
const styles = StyleSheet.create({
  mark: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  ticket: { backgroundColor: paper.bg, borderRadius: 24, borderCurve: 'continuous', padding: 20, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tear: { borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: paper.line },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 14 },
});
