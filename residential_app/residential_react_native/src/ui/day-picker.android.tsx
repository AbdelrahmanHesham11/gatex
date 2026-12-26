import { DatePickerDialog, Host } from '@expo/ui/jetpack-compose';
import { useSettings } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import { local, type DayPickerProps } from './day-picker-props';

/** Android's own date dialog, in the app's colors. It counts in UTC days. */
export function DayPicker({ value, min, max, onPick, onClose }: DayPickerProps) {
  const c = useTheme();
  const { t } = useSettings();
  return (
    <Host colorScheme={c.dark ? 'dark' : 'light'} seedColor={c.accent}>
      <DatePickerDialog
        initialDate={`${value}T00:00:00.000Z`}
        selectableDates={{ start: local(min), ...(max && { end: local(max) }) }}
        color={c.accent}
        elementColors={{ containerColor: c.raised, titleContentColor: c.text2, headlineContentColor: c.text, weekdayContentColor: c.text2, dayContentColor: c.text, disabledDayContentColor: c.disabled, navigationContentColor: c.text, subheadContentColor: c.text, selectedDayContainerColor: c.accent, selectedDayContentColor: c.onAccent, todayContentColor: c.accent, todayDateBorderColor: c.accent, dividerColor: c.line }}
        confirmButtonLabel={t.done}
        dismissButtonLabel={t.cancel}
        onDateSelected={(d) => { onClose(); onPick(d.toISOString().slice(0, 10)); }}
        onDismissRequest={onClose}
      />
    </Host>
  );
}
