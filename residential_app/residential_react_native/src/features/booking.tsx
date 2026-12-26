import { useQueries } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { activeUnits, useMe } from '@/lib/data';
import { dayIn, useFormat } from '@/lib/format';
import { useTheme } from '@/lib/theme';
import type { Booking } from '@/lib/types';
import { Text } from '@/ui/text';

/** "2026-12-08", "19:00:00" → that moment, wherever the phone is. */
export function startsAt(b: Pick<Booking, 'day' | 'start_time'>, timezone: string) {
  const guess = Date.parse(`${b.day.slice(0, 10)}T${b.start_time.slice(0, 5)}:00Z`);
  const there = new Date(guess);
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(there);
  const seen = Date.parse(`${dayIn(timezone, there)}T${clock}:00Z`);
  return guess - (seen - guess);
}
export const isOver = (b: Booking, timezone: string, now: number) => b.status === 'cancelled' || startsAt(b, timezone) + b.minutes * 60_000 < now;
/** The time, moving on every half minute, so rules that depend on it change by themselves. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  return now;
}

/** The API lists bookings per home, and a notification can be about any of my homes. */
export function useBooking(id: number) {
  const { data: me } = useMe();
  const units = activeUnits(me);
  const lists = useQueries({
    queries: units.map((u) => ({ queryKey: [`/v1/bookings?unit_id=${u.unit_id}`], queryFn: ({ signal }: { signal: AbortSignal }) => api.get<{ bookings: Booking[] }>(`/v1/bookings?unit_id=${u.unit_id}`, signal) })),
  });
  const at = lists.findIndex((l) => l.data?.bookings.some((b) => b.id === id));
  return {
    data: at < 0 ? (lists.every((l) => l.data) ? null : undefined) : { booking: lists[at].data!.bookings.find((b) => b.id === id)!, home: units[at] },
    error: lists.find((l) => l.error)?.error ?? null, refetch: () => Promise.all(lists.map((l) => l.refetch())),
  };
}

export function DayBadge({ day }: { day: string }) {
  const c = useTheme();
  const f = useFormat();
  return (
    <View accessible={false} style={[styles.badge, { backgroundColor: c.accentSoft }]}>
      <Text kind="tag" color="accent" maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ fontSize: 10.5, lineHeight: 14 }}>{f.month(day)}</Text>
      <Text kind="strong" color="accent" maxFontSizeMultiplier={1.2} style={{ fontSize: 18, lineHeight: 22 }}>{f.monthDay(day)}</Text>
    </View>
  );
}
const styles = StyleSheet.create({ badge: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' } });
