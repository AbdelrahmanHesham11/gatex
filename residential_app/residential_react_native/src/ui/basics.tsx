import { Children, Fragment, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { initials } from '@/lib/format';
import { useT } from '@/lib/settings';
import { ios, toneOf, useTheme, type Tone } from '@/lib/theme';
import { Icon, type IconName } from './icon';
import { Photo } from './photo';
import { Text } from './text';

/** Fades on iPhone, ripples on Android. */
export function Touch({ style, disabled, children, ...props }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled: !!disabled, ...props.accessibilityState }}
      android_ripple={{ color: c.dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)', foreground: true }}
      {...props}
      style={({ pressed }) => [style, styles.clip, ios && pressed && { opacity: 0.6 }]}>
      {children}
    </Pressable>
  );
}

type ButtonKind = 'primary' | 'tonal' | 'text' | 'danger' | 'dangerText';
export function Button({ label, onPress, kind = 'primary', icon, busy, disabled, small, testID }: {
  label: string; onPress: () => void; kind?: ButtonKind; icon?: IconName; busy?: boolean; disabled?: boolean; small?: boolean; testID?: string;
}) {
  const c = useTheme();
  const look = {
    primary: { bg: c.primary, fg: c.onPrimary }, tonal: { bg: c.selected, fg: c.text }, text: { bg: 'transparent', fg: c.text },
    danger: { bg: c.red, fg: c.onRed }, dangerText: { bg: 'transparent', fg: c.red },
  }[kind];
  const off = disabled && !busy;
  const fg = off ? c.disabled : look.fg;
  return (
    <Touch
      testID={testID} onPress={onPress} disabled={disabled || busy} accessibilityLabel={label} accessibilityState={{ busy }}
      style={[styles.button, small && styles.buttonSmall, { backgroundColor: off && look.bg !== 'transparent' ? c.raised : look.bg }]}>
      {busy ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} size={small ? 17 : 20} color={fg} />}
      <Text kind="strong" color={fg} center numberOfLines={2} style={small && styles.smallLabel}>{label}</Text>
    </Touch>
  );
}

export function RoundButton({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const c = useTheme();
  return (
    <Touch testID={testID} onPress={onPress} accessibilityLabel={label} hitSlop={2} style={[styles.round, { backgroundColor: c.card, borderColor: c.line }]}>
      <Icon name={icon} size={21} />
    </Touch>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useTheme();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line }, style]}>{children}</View>;
}

/** Rows that belong together: one card with thin lines on iPhone, separate pieces with a small gap on Android. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const c = useTheme();
  const rows = Children.toArray(children);
  if (!rows.length) return null;
  return (
    <View>
      {title && <SectionTitle>{title}</SectionTitle>}
      <View style={[styles.group, ios ? { backgroundColor: c.card } : styles.pieces]}>
        {rows.map((row, i) => (
          <Fragment key={i}>
            {ios && i > 0 && <View style={[styles.line, { backgroundColor: c.lineStrong }]} />}
            {ios ? row : <View style={[styles.piece, { backgroundColor: c.card }]}>{row}</View>}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

export function Row({ icon, before, title, sub, value, after, onPress, danger, testID, label }: {
  icon?: IconName; before?: ReactNode; title: string; sub?: string; value?: string; after?: ReactNode; onPress?: () => void; danger?: boolean; testID?: string; label?: string;
}) {
  const c = useTheme();
  const inside = (
    <>
      {icon && <Icon name={icon} size={22} color={danger ? c.red : c.accent} />}
      {before}
      <View style={styles.rowText}>
        <Text kind={sub ? 'strong' : 'body'} color={danger ? 'red' : 'text'}>{title}</Text>
        {!!sub && <Text kind="sub" style={{ marginTop: 1 }}>{sub}</Text>}
      </View>
      {!!value && <Text kind="sub">{value}</Text>}
      {after}
      {ios && onPress && !danger && <Icon name="chevron" size={13} color={c.disabled} bold />}
    </>
  );
  return onPress
    ? <Touch testID={testID} onPress={onPress} accessibilityLabel={label ?? [title, sub, value].filter(Boolean).join(', ')} style={styles.row}>{inside}</Touch>
    : <View style={styles.row}>{inside}</View>;
}

/** A label and its value, like "Date: Today". */
export function Detail({ label, value, after }: { label: string; value?: string; after?: ReactNode }) {
  return (
    <View accessible={!after} style={[styles.row, styles.detail]}>
      <Text color="text2" style={{ flexShrink: 0 }}>{label}</Text>
      {value !== undefined && <Text kind="strong" selectable style={styles.detailValue}>{value}</Text>}
      {after}
    </View>
  );
}

export const SectionTitle = ({ children }: { children: string }) => <Text kind="tag" color="text2" accessibilityRole="header" style={styles.sectionTitle}>{children}</Text>;

export function Tag({ children, tone = 'grey' }: { children: string; tone?: Tone }) {
  const { fg, bg } = toneOf(useTheme(), tone);
  return <View style={[styles.tag, { backgroundColor: bg }]}><Text kind="tag" color={fg}>{children}</Text></View>;
}

export function Avatar({ name, photo, size = 44 }: { name: string; photo?: number | null; size?: number }) {
  const c = useTheme();
  const shape = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[shape, styles.center, { backgroundColor: c.avatar }]}>
      <Text kind="strong" color={c.onAvatar} maxFontSizeMultiplier={1} style={{ fontSize: size * 0.34, lineHeight: size * 0.5 }}>{initials(name)}</Text>
      {!!photo && <Photo id={photo} style={[StyleSheet.absoluteFill, shape]} />}
    </View>
  );
}

/** Pick one (or see what is picked). Material's filter chip, and the same shape on iPhone. */
export function Chip({ label, on, onPress, icon, testID }: { label: string; on: boolean; onPress: () => void; icon?: IconName; testID?: string }) {
  const c = useTheme();
  return (
    <Touch
      testID={testID} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on, checked: on }} hitSlop={{ top: 4, bottom: 4 }}
      style={[styles.chip, { backgroundColor: on ? c.chip : c.card, borderColor: on ? c.chip : c.lineStrong }]}>
      {on && !ios ? <Icon name="check" size={18} color={c.onChip} /> : icon && <Icon name={icon} size={18} color={on ? c.onChip : c.text2} />}
      <Text kind="sub" color={on ? c.onChip : 'text'} style={{ fontWeight: '500' }}>{label}</Text>
    </Touch>
  );
}

export function Note({ tone, icon, title, children, action }: { tone: Tone; icon?: IconName; title?: string; children?: ReactNode; action?: ReactNode }) {
  const c = useTheme();
  const { fg, bg } = toneOf(c, tone);
  return (
    <View accessibilityLiveRegion="polite" style={[styles.note, { backgroundColor: bg }]}>
      {(title || icon) && (
        <View style={styles.noteTitle}>
          {icon && <Icon name={icon} size={17} color={fg} bold />}
          {title && <Text kind="strong" color={fg} style={{ fontSize: 15 }}>{title}</Text>}
        </View>
      )}
      {typeof children === 'string' ? <Text kind="sub" color="text">{children}</Text> : children}
      {action}
    </View>
  );
}
export const ErrorNote = ({ children }: { children: string | null }) => (children ? <Note tone="red"><Text kind="sub" color="red" accessibilityRole="alert">{children}</Text></Note> : null);

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: { label: string; onPress: () => void; testID?: string } }) {
  const c = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: c.accentSoft }]}><Icon name={icon} size={30} color={c.accent} /></View>
      <Text kind="heading" center>{title}</Text>
      {!!body && <Text kind="sub" center>{body}</Text>}
      {action && <View style={{ marginTop: 10 }}><Button small label={action.label} onPress={action.onPress} testID={action.testID} /></View>}
    </View>
  );
}

export function Loading() {
  const t = useT();
  const c = useTheme();
  return <View style={styles.loading}><ActivityIndicator size="large" color={c.accent} accessibilityLabel={t.loading} /></View>;
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: ios ? 50 : 56, borderRadius: 28, paddingHorizontal: 22, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonSmall: { minHeight: ios ? 44 : 48, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 6 },
  smallLabel: { fontSize: 15, lineHeight: 20 },
  round: { width: ios ? 44 : 48, height: ios ? 44 : 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  group: { borderRadius: ios ? 22 : 20, overflow: 'hidden' },
  pieces: { gap: 2 },
  piece: { borderRadius: 4, overflow: 'hidden' },
  line: { height: StyleSheet.hairlineWidth, marginStart: 16, opacity: 0.7 },
  row: { minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14 },
  rowText: { flex: 1 },
  detail: { minHeight: 50, justifyContent: 'space-between', gap: 16 },
  detailValue: { flexShrink: 1, fontSize: 15, textAlign: 'right' },
  sectionTitle: { marginHorizontal: 16, marginBottom: 8 },
  tag: { minHeight: 26, borderRadius: 13, paddingHorizontal: 10, paddingVertical: 4, justifyContent: 'center', flexShrink: 0 },
  chip: { minHeight: 40, borderRadius: ios ? 20 : 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 },
  note: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  noteTitle: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  empty: { alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 36 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  loading: { flex: 1, minHeight: 240, alignItems: 'center', justifyContent: 'center' },
});
