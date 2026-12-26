import { Linking } from 'react-native';
import { useHome } from '@/lib/data';
import { dayIn, useFormat, weekday } from '@/lib/format';
import { useT } from '@/lib/settings';

export const call = (number: string) => void Linking.openURL(`tel:${number}`).catch(() => {});

/** The office of this home's compound. */
export function useOffice() {
  const t = useT();
  const { unit, timezone } = useHome();
  const f = useFormat(timezone);
  const today = unit?.compound.office_hours?.[weekday(dayIn(timezone))];
  return {
    compound: unit?.compound,
    hours: !today ? undefined : today.open && today.from && today.to ? t.openToday(f.hour(today.from), f.hour(today.to)) : t.closedToday,
  };
}
