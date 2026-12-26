import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { StyleSheet, View } from 'react-native';
import { useSettings } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import { local, type DayPickerProps } from './day-picker-props';

const toDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The iPhone's calendar, inside the page. */
export function DayPicker({ value, min, max, onPick }: DayPickerProps) {
  const c = useTheme();
  const { language } = useSettings();
  return (
    <View style={[styles.calendar, { backgroundColor: c.card }]}>
      <DateTimePicker value={local(value)} minimumDate={local(min)} maximumDate={max ? local(max) : undefined} mode="date" accentColor={c.accent} display="inline" locale={language === 'ar' ? 'ar_EG' : 'en_US'} themeVariant={c.dark ? 'dark' : 'light'} onValueChange={(_, d) => onPick(toDay(d))} style={{ height: 340 }} />
    </View>
  );
}

const styles = StyleSheet.create({ calendar: { borderRadius: 22, padding: 10, overflow: 'hidden' } });
