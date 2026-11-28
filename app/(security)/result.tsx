import { useLocalSearchParams, useRouter } from 'expo-router';
import { CircleCheck, CircleX, Clock } from 'lucide-react-native';
import type { ComponentType } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import { Pill } from '../../components/StatusPill';
import { copy, type ScanOutcome } from '../../data/mock';
import { formatDateTime, formatTime } from '../../lib/format';
import { useApp } from '../../state/AppContext';
import { colors, gutter, hairline, radius, space, type } from '../../theme/tokens';

interface StateStyle {
  tint: string;
  fg: string;
  icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  label: string;
}

const STATES: Record<ScanOutcome, StateStyle> = {
  Valid: { tint: colors.successSoft, fg: colors.success, icon: CircleCheck, label: 'Valid' },
  Expired: { tint: colors.warnSoft, fg: colors.warn, icon: Clock, label: 'Expired' },
  Denied: { tint: colors.dangerSoft, fg: colors.danger, icon: CircleX, label: 'Denied' },
};

export default function ScanResult() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { scans, getPass } = useApp();
  const scan = scans.find((s) => s.id === id);
  const pass = scan ? getPass(scan.passId) : undefined;

  const next = () => (router.canGoBack() ? router.back() : router.replace('/(security)'));

  if (!scan || !pass) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={[type.caption, styles.mute, styles.missing]}>Scan not found.</Text>
        <View style={styles.footer}>
          <Button label={copy.scanNext} onPress={next} />
        </View>
      </SafeAreaView>
    );
  }

  const state = STATES[scan.outcome];
  const Icon = state.icon;
  const reason =
    scan.outcome === 'Valid'
      ? `Entry logged at ${formatTime(scan.at)} · ${scan.gate}`
      : scan.outcome === 'Expired'
        ? `Pass ended ${formatDateTime(pass.validTo)}`
        : 'Pass revoked by resident. Do not admit.';

  const rows: [string, string, string?][] = [
    ['Valid from', formatDateTime(pass.validFrom)],
    ['Valid to', formatDateTime(pass.validTo)],
    ['Gates', pass.gates.length === 4 ? 'All gates' : pass.gates.join(', ')],
    ['Host unit', pass.unit],
    ['Scanned', `${formatTime(scan.at)} · ${scan.gate}`],
  ];
  if (pass.plate) rows.push(['Vehicle', pass.plate.ar, pass.plate.latin]);

  return (
    <View style={styles.safe}>
      <SafeAreaView edges={['top']} style={[styles.hero, { backgroundColor: state.tint }]}>
        <View style={styles.heroInner}>
          <Icon size={48} color={state.fg} strokeWidth={1.75} />
          <Text style={[type.display, { color: state.fg }]}>{state.label}</Text>
          <Text style={[type.caption, styles.ink, styles.centerText]}>{reason}</Text>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <View style={styles.flex}>
              <Text style={[type.title, styles.ink]} numberOfLines={1}>
                {pass.visitor}
              </Text>
              <Text style={[type.caption, styles.mute]}>{pass.phone}</Text>
            </View>
            <Pill label={pass.type} tone="outline" />
          </View>
          {rows.map(([label, value, secondary]) => (
            <View key={label} style={styles.dlRow}>
              <Text style={[type.caption, styles.mute]}>{label}</Text>
              <View style={styles.dlValueWrap}>
                <Text
                  style={[secondary ? type.bodyStrong : type.monoSmall, styles.ink, styles.dlValue, secondary ? styles.rtl : null]}
                  numberOfLines={2}
                >
                  {value}
                </Text>
                {secondary ? <Text style={[type.monoSmall, styles.mute]}>{secondary}</Text> : null}
              </View>
            </View>
          ))}
          <View style={styles.codeRow}>
            <Text style={[type.caption, styles.mute]}>Pass code</Text>
            <Text style={[type.monoLarge, styles.ink]}>{pass.code}</Text>
          </View>
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.footer}>
        <Button label={copy.scanNext} onPress={next} />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  hero: {
    minHeight: '33%',
    justifyContent: 'center',
  },
  heroInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    paddingHorizontal: gutter,
    paddingVertical: space[8],
  },
  content: {
    paddingHorizontal: gutter,
    paddingTop: space[5],
    paddingBottom: space[6],
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: hairline,
    borderColor: colors.line,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    padding: space[4],
  },
  flex: {
    flex: 1,
  },
  dlRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space[4],
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
  dlValueWrap: {
    flexShrink: 1,
    alignItems: 'flex-end',
  },
  dlValue: {
    textAlign: 'right',
  },
  rtl: {
    writingDirection: 'rtl',
  },
  codeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space[4],
    paddingVertical: space[4],
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
  footer: {
    paddingHorizontal: gutter,
    paddingTop: space[3],
    paddingBottom: space[4],
    borderTopWidth: hairline,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
  },
  missing: {
    flex: 1,
    textAlign: 'center',
    textAlignVertical: 'center',
    paddingTop: space[12],
  },
  ink: {
    color: colors.ink,
  },
  mute: {
    color: colors.inkMute,
  },
  centerText: {
    textAlign: 'center',
  },
});
