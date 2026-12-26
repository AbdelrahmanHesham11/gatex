import { StyleSheet, View } from 'react-native';
import { useGet } from '@/lib/data';
import { addDays, useFormat, weekday } from '@/lib/format';
import { useT } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import type { Facility, Hour } from '@/lib/types';
import { Empty, Touch } from '@/ui/basics';
import { Load, Sideways } from '@/ui/screen';
import { Text } from '@/ui/text';
import { startsAt, useNow } from './booking';

/** The days and hours of one facility. Used to book and to change a booking. */
export function SlotPicker({ facility, unitId, timezone, day, hour, people, onDay, onHour }: {
  facility: Facility; unitId: number; timezone: string; day: string; hour: string | null; people: number; onDay: (day: string) => void; onHour: (hour: string) => void;
}) {
  const t = useT();
  const c = useTheme();
  const f = useFormat(timezone);
  const hours = useGet<{ hours: Hour[] }>(`/v1/facilities/${facility.id}/hours?unit_id=${unitId}&day=${day}`);
  const now = useNow();
  const days = Array.from({ length: facility.book_days_ahead + 1 }, (_, i) => addDays(f.today, i));
  return (
    <>
      <Sideways gap={6}>
        {days.map((d) => {
          const on = d === day, open = facility.open_weekdays.includes(weekday(d));
          return (
            <Touch
              key={d} testID={`day-${d}`} disabled={!open} onPress={() => onDay(d)} accessibilityRole="radio" accessibilityState={{ selected: on, checked: on, disabled: !open }} accessibilityLabel={f.day(d)}
              style={[styles.day, { backgroundColor: on ? c.accent : open ? c.card : 'transparent', borderColor: on ? c.accent : c.line }]}>
              <Text kind="small" color={on ? c.onAccent : open ? 'text2' : 'disabled'} maxFontSizeMultiplier={1.3} style={{ fontSize: 12 }}>{f.weekday(d)}</Text>
              <Text kind="strong" color={on ? c.onAccent : open ? 'text' : 'disabled'} maxFontSizeMultiplier={1.3} style={{ fontSize: 18 }}>{f.monthDay(d)}</Text>
            </Touch>
          );
        })}
      </Sideways>
      <View style={{ gap: 10 }}>
        <View style={styles.between}><Text kind="strong">{t.availableTimes}</Text><Text kind="small">{t.perBooking(facility.session_minutes)}</Text></View>
        <Load of={hours}>
          {({ hours: all }) => {
            const hours = day === f.today ? all.filter((h) => startsAt({ day, start_time: h.start_time }, timezone) > now) : all; // not the ones already past
            const parts = [
              { title: t.partMorning, hours: hours.filter((h) => h.start_time < '12') },
              { title: t.partAfternoon, hours: hours.filter((h) => h.start_time >= '12' && h.start_time < '17') },
              { title: t.partEvening, hours: hours.filter((h) => h.start_time >= '17') },
            ].filter((p) => p.hours.length);
            if (!parts.length) return <Empty icon="calendar" title={t.noTimes} body={t.noTimesBody} />;
            return (
              <View accessibilityRole="radiogroup" style={{ gap: 14 }}>
                {parts.map((part) => (
                  <View key={part.title} style={{ gap: 8 }}>
                    <Text kind="tag" color="text2" style={{ marginHorizontal: 4 }}>{part.title}</Text>
                    <View style={styles.grid}>
                      {part.hours.map((h) => {
                        const time = h.start_time.slice(0, 5), on = time === hour;
                        const why = h.mine ? t.yours : h.closed ? t.closed : h.places_left < people ? t.full : null; // a home books an hour once
                        const note = why ?? (facility.mode === 'shared' ? t.placesLeft(h.places_left) : null);
                        const look = h.mine ? { backgroundColor: c.accentSoft, borderColor: c.accentSoft }
                          : why ? { borderColor: c.lineStrong, borderStyle: 'dashed' as const }
                          : on ? { backgroundColor: c.accent, borderColor: c.accent } : { backgroundColor: c.card, borderColor: c.line };
                        return (
                          <Touch
                            key={time} testID={`hour-${time}`} disabled={!!why} onPress={() => onHour(time)} accessibilityRole="radio" accessibilityState={{ selected: on, checked: on, disabled: !!why }}
                            accessibilityLabel={f.list(f.hour(time), note)} style={[styles.hour, look]}>
                            <Text kind="strong" center color={h.mine ? 'accent' : why ? 'disabled' : on ? c.onAccent : 'text'} maxFontSizeMultiplier={1.4} style={{ fontSize: 15 }}>{f.hour(time)}</Text>
                            {note && <Text kind="small" center color={h.mine ? 'accent' : why ? 'disabled' : on ? c.onAccent : 'text2'} maxFontSizeMultiplier={1.3} style={{ fontSize: 11.5, lineHeight: 14 }}>{note}</Text>}
                          </Touch>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </View>
            );
          }}
        </Load>
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  day: { width: 50, minHeight: 64, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  between: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginHorizontal: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hour: { width: '31.6%', flexGrow: 1, maxWidth: '32.5%', minHeight: 48, borderRadius: 14, borderWidth: 1, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
});
