import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import type { PassStatus } from '../data/mock';
import { colors, hairline, radius, type } from '../theme/tokens';

export type PillTone = 'accent' | 'neutral' | 'warn' | 'danger' | 'outline';

const tones: Record<PillTone, { bg: string; fg: string; border: string }> = {
  accent: { bg: colors.accentSoft, fg: colors.accent, border: colors.accentSoft },
  neutral: { bg: colors.paper, fg: colors.inkMute, border: colors.line },
  warn: { bg: colors.warnSoft, fg: colors.warn, border: colors.warnSoft },
  danger: { bg: colors.dangerSoft, fg: colors.danger, border: colors.dangerSoft },
  outline: { bg: colors.surface, fg: colors.inkMute, border: colors.line },
};

const statusTone: Record<PassStatus, PillTone> = {
  Active: 'accent',
  Used: 'neutral',
  Expired: 'warn',
  Revoked: 'danger',
};

export function Pill({ label, tone = 'outline', style }: { label: string; tone?: PillTone; style?: ViewStyle }) {
  const t = tones[tone];
  return (
    <View style={[styles.pill, { backgroundColor: t.bg, borderColor: t.border }, style]}>
      <Text style={[type.pill, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function StatusPill({ status, style }: { status: PassStatus; style?: ViewStyle }) {
  return <Pill label={status} tone={statusTone[status]} style={style} />;
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    borderWidth: hairline,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
});
