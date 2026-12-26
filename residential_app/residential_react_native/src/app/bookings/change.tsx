import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api } from '@/lib/api';
import { refresh, useAction, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { Booking, Facility, MyUnit } from '@/lib/types';
import { say } from '@/ui/ask';
import { Button, Empty, ErrorNote } from '@/ui/basics';
import { CloseButton } from '@/ui/header';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { useBooking } from '@/features/booking';
import { SlotPicker } from '@/features/slot-picker';

export default function ChangeBooking() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const found = useBooking(Number(id));
  return <><CloseButton /><Load of={found}>{(x) => (x ? <Change b={x.booking} home={x.home} /> : <Empty icon="calendar" title={t.errors.not_found} />)}</Load></>;
}

function Change({ b, home }: { b: Booking; home: MyUnit }) {
  const t = useT();
  const { timezone } = useHome();
  const f = useFormat(timezone);
  const facilities = useGet<{ facilities: Facility[] }>(`/v1/facilities?unit_id=${home.unit_id}`);
  const [day, setDay] = useState(b.day.slice(0, 10));
  const [hour, setHour] = useState<string | null>(null);
  const { busy, error, run, clear } = useAction();
  async function change() {
    const changed = await run(() => api.patch(`/v1/bookings/${b.id}`, { day, start_time: hour! }));
    await refresh('/v1/bookings', '/v1/facilities');
    if (!changed) return setHour(null);
    say(t.timeChanged);
    router.back();
  }
  return (
    <Screen footer={<><ErrorNote>{error}</ErrorNote><Button testID="save-time" label={hour ? t.changeTo(f.weekday(day), f.hour(hour)) : t.pickTime} onPress={change} busy={busy} disabled={!hour} /></>}>
      <Text kind="title">{f.pick(b, 'name')}</Text>
      <Text color="text2">{t.nowBooked(f.list(f.day(b.day), f.hours(b.start_time, b.minutes)))}</Text>
      <Load of={facilities}>
        {({ facilities }) => {
          const facility = facilities.find((x) => x.id === b.facility_id);
          return facility
            ? <SlotPicker facility={facility} unitId={home.unit_id} timezone={timezone} day={day} hour={hour} people={b.people} onDay={(d) => { setDay(d); setHour(null); clear(); }} onHour={(h) => { setHour(h); clear(); }} />
            : <Empty icon="calendar" title={t.noTimes} />;
        }}
      </Load>
      <Text kind="sub">{t.keepsOld}</Text>
    </Screen>
  );
}
