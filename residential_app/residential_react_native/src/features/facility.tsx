import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useGet } from '@/lib/data';
import { useFormat, weekday } from '@/lib/format';
import { useT } from '@/lib/settings';
import { toneOf, useTheme, type Tone } from '@/lib/theme';
import type { Facility, Hour } from '@/lib/types';
import { Icon, type IconName } from '@/ui/icon';
import { Photo } from '@/ui/photo';
import { startsAt } from './booking';

/** Management types the names freely, so the picture is chosen from the words in them. */
const looks: [RegExp, IconName, Tone][] = [
  [/pool|swim|aqua|مسبح|سباحة/i, 'pool', 'blue'],
  [/padel|tennis|squash|بادل|تنس|اسكواش/i, 'racket', 'green'],
  [/gym|fitness|جيم|لياقة/i, 'gym', 'amber'],
  [/football|soccer|كرة قدم|كرة القدم/i, 'football', 'green'],
  [/basket|سلة/i, 'basketball', 'red'],
  [/bbq|barbecue|grill|شواء/i, 'grill', 'red'],
  [/spa|sauna|yoga|سبا|ساونا|يوجا/i, 'spa', 'accent'],
  [/kids|play|أطفال|ألعاب/i, 'kids', 'yellow'],
  [/club|hall|lounge|party|نادي|قاعة/i, 'hall', 'accent'],
];
const lookOf = (x: Facility) => looks.find(([words]) => words.test(`${x.name_en} ${x.name_ar}`)) ?? ([/./, 'calendar', 'accent'] as const);

/** Management's photo, or a drawing in the facility's colour until there is one. */
export function FacilityPicture({ facility, style }: { facility: Facility; style?: StyleProp<ViewStyle> }) {
  const [, icon, tone] = lookOf(facility);
  const c = useTheme();
  const { fg, bg } = toneOf(c, tone);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.picture, { backgroundColor: bg }, style]}>
      {facility.photo_file_id
        ? <Photo id={facility.photo_file_id} style={StyleSheet.absoluteFill} />
        : (
          <>
            <View style={[styles.ring, { borderColor: fg }]} />
            <View style={styles.big}><Icon name={icon} size={104} color={fg} /></View>
            <View style={[styles.mark, { backgroundColor: c.card }]}><Icon name={icon} size={26} color={fg} /></View>
          </>
        )}
    </View>
  );
}

/** How today looks, in one line. The same answer opens the booking page at once. */
export function useToday(facility: Facility, unitId: number, timezone: string, now: number): { text: string; free: boolean } | null {
  const t = useT();
  const f = useFormat(timezone);
  const open = facility.open_weekdays.includes(weekday(f.today));
  const { data } = useGet<{ hours: Hour[] }>(open ? `/v1/facilities/${facility.id}/hours?unit_id=${unitId}&day=${f.today}` : null);
  if (!open) return { text: t.closedToday, free: false };
  if (!data) return null;
  const left = data.hours.filter((h) => startsAt({ day: f.today, start_time: h.start_time }, timezone) > now);
  if (!left.length) return { text: t.noMoreToday, free: false };
  if (left.every((h) => h.closed)) return { text: t.closedToday, free: false };
  const next = left.find((h) => !h.closed && !h.mine && h.places_left > 0);
  return next ? { text: t.nextFree(f.hour(next.start_time)), free: true } : { text: t.fullToday, free: false };
}

export function useSharing() {
  const t = useT();
  return (x: Facility) => (x.mode === 'whole' ? t.privateUse(x.max_per_booking) : t.sharedUse(x.capacity));
}

const styles = StyleSheet.create({
  picture: { height: 132, overflow: 'hidden' },
  ring: { position: 'absolute', end: -46, top: -34, width: 200, height: 200, borderRadius: 100, borderWidth: 1.5, opacity: 0.22 },
  big: { position: 'absolute', end: 6, top: 14, opacity: 0.24 },
  mark: { position: 'absolute', start: 16, top: 16, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
