import { Check, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type TextInputProps } from 'react-native';
import { formatDateTime, isSameDay } from '../lib/format';
import { colors, fonts, hairline, icon, radius, space, type } from '../theme/tokens';

function Label({ label, hint, error }: { label: string; hint?: string; error?: string }) {
  return (
    <View style={styles.labelRow}>
      <Text style={[type.captionStrong, styles.label]}>{label}</Text>
      {error ? (
        <Text style={[type.caption, styles.error]}>{error}</Text>
      ) : hint ? (
        <Text style={[type.caption, styles.hint]}>{hint}</Text>
      ) : null}
    </View>
  );
}

interface GroupProps {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export function FieldGroup({ label, hint, error, children }: GroupProps) {
  return (
    <View style={styles.group}>
      <Label label={label} hint={hint} error={error} />
      {children}
    </View>
  );
}

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  mono?: boolean;
}

export function Field({ label, hint, error, mono, style, multiline, ...rest }: FieldProps) {
  return (
    <FieldGroup label={label} hint={hint} error={error}>
      <TextInput
        placeholderTextColor={colors.inkMute}
        selectionColor={colors.accent}
        multiline={multiline}
        style={[
          styles.input,
          mono ? type.mono : type.body,
          multiline && styles.multiline,
          error ? styles.inputError : null,
          { fontFamily: mono ? fonts.mono : fonts.regular },
          style,
        ]}
        {...rest}
      />
    </FieldGroup>
  );
}

interface TriggerProps {
  value: string;
  open: boolean;
  onPress: () => void;
  mono?: boolean;
}

function Trigger({ value, open, onPress, mono }: TriggerProps) {
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={[styles.input, styles.trigger, open && styles.triggerOpen]}
    >
      <Text style={[mono ? type.mono : type.body, styles.value]} numberOfLines={1}>
        {value}
      </Text>
      <Chevron size={icon.size} color={colors.inkMute} strokeWidth={icon.stroke} />
    </Pressable>
  );
}

interface SelectProps<T extends string> {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  open: boolean;
  onToggle: () => void;
}

export function SelectField<T extends string>({ label, options, value, onChange, open, onToggle }: SelectProps<T>) {
  return (
    <FieldGroup label={label}>
      <Trigger value={value} open={open} onPress={onToggle} />
      {open ? (
        <View style={styles.panel}>
          {options.map((option, i) => {
            const selected = option === value;
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => {
                  onChange(option);
                  onToggle();
                }}
                style={({ pressed }) => [styles.option, i > 0 && styles.optionDivider, pressed && styles.optionPressed]}
              >
                <Text style={[type.body, styles.value]}>{option}</Text>
                {selected ? <Check size={icon.size} color={colors.accent} strokeWidth={icon.stroke} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </FieldGroup>
  );
}

const DAY_MS = 86_400_000;
const SLOT_MINUTES = 30;
const TIME_CHIP = 64;

function startOfDay(ts: number) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dayChipLabel(ts: number, today: number) {
  if (isSameDay(ts, today)) return 'Today';
  if (isSameDay(ts, today + DAY_MS)) return 'Tomorrow';
  const d = new Date(ts);
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${d.getDate()}`;
}

interface DateTimeProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  open: boolean;
  onToggle: () => void;
  now: number;
}

export function DateTimeField({ label, value, onChange, open, onToggle, now }: DateTimeProps) {
  const today = startOfDay(now);
  const days = Array.from({ length: 8 }, (_, i) => today + i * DAY_MS);
  const selectedDay = startOfDay(value);
  const minutesOfDay = Math.round((value - selectedDay) / 60_000);
  const slots = Array.from({ length: (24 * 60) / SLOT_MINUTES }, (_, i) => i * SLOT_MINUTES);
  const selectedSlot = Math.floor(minutesOfDay / SLOT_MINUTES);
  const timeStrip = useRef<ScrollViewInstance>(null);

  return (
    <FieldGroup label={label}>
      <Trigger value={formatDateTime(value)} open={open} onPress={onToggle} mono />
      {open ? (
        <View style={[styles.panel, styles.pickerPanel]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {days.map((day) => {
              const selected = day === selectedDay;
              return (
                <Chip
                  key={day}
                  label={dayChipLabel(day, today)}
                  selected={selected}
                  onPress={() => onChange(day + minutesOfDay * 60_000)}
                />
              );
            })}
          </ScrollView>
          <ScrollView
            ref={timeStrip}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            onLayout={() =>
              timeStrip.current?.scrollTo({ x: Math.max(0, selectedSlot - 2) * (TIME_CHIP + space[2]), animated: false })
            }
          >
            {slots.map((m, i) => {
              const hh = String(Math.floor(m / 60)).padStart(2, '0');
              const mm = String(m % 60).padStart(2, '0');
              return (
                <Chip
                  key={m}
                  mono
                  label={`${hh}:${mm}`}
                  selected={i === selectedSlot}
                  onPress={() => onChange(selectedDay + m * 60_000)}
                />
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </FieldGroup>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  mono,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  mono?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, mono && styles.chipFixed, selected && styles.chipSelected]}
    >
      <Text style={[mono ? type.monoSmall : type.caption, { color: selected ? colors.accent : colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: space[2],
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  label: {
    color: colors.ink,
  },
  hint: {
    color: colors.inkMute,
  },
  error: {
    color: colors.danger,
  },
  inputError: {
    borderColor: colors.danger,
  },
  input: {
    minHeight: 48,
    borderRadius: radius.input,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: space[3] + 2,
    paddingVertical: space[3],
    color: colors.ink,
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
  },
  triggerOpen: {
    borderColor: colors.accent,
  },
  value: {
    color: colors.ink,
    flexShrink: 1,
  },
  panel: {
    borderRadius: radius.input,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  pickerPanel: {
    paddingVertical: space[3],
    gap: space[2],
  },
  option: {
    height: 48,
    paddingHorizontal: space[3] + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionDivider: {
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
  optionPressed: {
    backgroundColor: colors.paper,
  },
  chips: {
    paddingHorizontal: space[3],
    gap: space[2],
  },
  chip: {
    height: 34,
    minWidth: 58,
    paddingHorizontal: space[3],
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  chipFixed: {
    width: TIME_CHIP,
    minWidth: TIME_CHIP,
    paddingHorizontal: 0,
  },
  chipSelected: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentSoft,
  },
});
