import { router } from 'expo-router';
import { useState } from 'react';
import { refresh, useHome, usePages } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { Booking } from '@/lib/types';
import { Empty, Group, Row, Tag } from '@/ui/basics';
import { Fab } from '@/ui/fab';
import { Segments } from '@/ui/form';
import { BarAdd } from '@/ui/header';
import { Load, Screen } from '@/ui/screen';
import { DayBadge, isOver, useNow } from '@/features/booking';

export default function Bookings() {
  const t = useT();
  const { id, timezone } = useHome();
  const f = useFormat(timezone);
  const [tab, setTab] = useState<'upcoming' | 'history'>('upcoming');
  const bookings = usePages<Booking>(`/v1/bookings?unit_id=${id}`, 'bookings');
  const now = useNow();
  const byTime = (a: Booking, b: Booking) => (a.day + a.start_time).localeCompare(b.day + b.start_time);
  const all = bookings.items ?? [];
  const next = all.filter((b) => !isOver(b, timezone, now)).sort(byTime);
  const past = all.filter((b) => isOver(b, timezone, now)).sort((a, b) => byTime(b, a));
  const months = [...new Set(past.map((b) => b.day.slice(0, 7)))];
  const book = () => router.dismissTo('/facilities');
  const row = (b: Booking) => (
    <Row
      key={b.id} testID={`booking-${b.id}`} before={<DayBadge day={b.day} />} title={f.pick(b, 'name')} sub={f.list(f.weekday(b.day), f.hours(b.start_time, b.minutes))}
      after={isOver(b, timezone, now) ? <Tag tone={b.status === 'cancelled' ? 'red' : 'grey'}>{b.status === 'cancelled' ? t.statusCancelled : t.completed}</Tag> : undefined} onPress={() => router.push(`/bookings/${b.id}`)}
    />
  );
  return (
    <>
      <Screen onRefresh={() => refresh('/v1/bookings')} onEnd={bookings.more}>
        <BarAdd label={t.bookPlace} onPress={book} />
        <Segments testID="bookings-tab" value={tab} onChange={setTab} options={[{ id: 'upcoming', label: t.upcoming, count: next.length }, { id: 'history', label: t.history }]} />
        <Load of={{ ...bookings, data: bookings.items }}>
          {() => (tab === 'upcoming'
            ? next.length ? <Group>{next.map(row)}</Group> : <Empty icon="calendar" title={t.noUpcoming} body={t.noUpcomingBody} action={{ label: t.bookPlace, onPress: book }} />
            : past.length ? months.map((m) => <Group key={m} title={f.monthYear(`${m}-01`)}>{past.filter((b) => b.day.startsWith(m)).map(row)}</Group>) : <Empty icon="clock" title={t.noPast} body={t.noPastBody} />)}
        </Load>
      </Screen>
      <Fab testID="new-booking" label={t.bookPlace} onPress={book} />
    </>
  );
}
