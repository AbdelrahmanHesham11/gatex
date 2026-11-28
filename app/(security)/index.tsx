import { useRouter } from 'expo-router';
import { Package, ScanLine } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import { RoleToggle, ScreenHeader } from '../../components/ScreenHeader';
import { guardPost, resident, type TimelineEvent } from '../../data/mock';
import { formatTime } from '../../lib/format';
import { useApp } from '../../state/AppContext';
import { colors, gutter, hairline, space, type } from '../../theme/tokens';

const FRAME = 240;
const BRACKET = 28;
const STROKE = 2;

export default function Scanner() {
  const router = useRouter();
  const { scans, getPass, simulateScan, logDelivery } = useApp();
  const [logged, setLogged] = useState<TimelineEvent | null>(null);

  useEffect(() => {
    if (!logged) return;
    const t = setTimeout(() => setLogged(null), 5000);
    return () => clearTimeout(t);
  }, [logged]);

  const scan = () => {
    const result = simulateScan();
    router.push({ pathname: '/result', params: { id: result.id } });
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScreenHeader context={`${guardPost.compound} · ${guardPost.gate}`} right={<RoleToggle />} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.viewport}>
          <View style={styles.frame}>
            <View style={[styles.bracket, styles.tl]} />
            <View style={[styles.bracket, styles.tr]} />
            <View style={[styles.bracket, styles.bl]} />
            <View style={[styles.bracket, styles.br]} />
          </View>
          <Text style={[type.caption, styles.viewportText]}>{"Align the visitor's QR inside the frame"}</Text>
        </View>

        <View style={styles.body}>
          <View style={styles.actions}>
            <Button label="Simulate scan" icon={ScanLine} onPress={scan} style={styles.flex} />
            <Button
              label="Log delivery"
              icon={Package}
              variant="outline"
              onPress={() => setLogged(logDelivery(guardPost.gate))}
              style={styles.flex}
            />
          </View>
          {logged ? (
            <Text style={[type.caption, styles.success]}>
              {`Delivery logged for ${resident.unit} at ${formatTime(logged.at)}. Resident notified.`}
            </Text>
          ) : null}

          <View style={styles.sectionHead}>
            <Text style={[type.overline, styles.mute]}>Recent scans</Text>
            <Text style={[type.monoSmall, styles.mute]}>{scans.length}</Text>
          </View>

          <View>
            {scans.map((s, i) => {
              const pass = getPass(s.passId);
              const ok = s.outcome === 'Valid';
              return (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/result', params: { id: s.id } })}
                  style={({ pressed }) => [styles.row, i === scans.length - 1 && styles.rowLast, pressed && styles.pressed]}
                >
                  <View style={[styles.dot, { backgroundColor: ok ? colors.success : colors.danger }]} />
                  <View style={styles.rowBody}>
                    <Text style={[type.body, styles.ink]} numberOfLines={1}>
                      {pass?.visitor ?? 'Unknown pass'}
                    </Text>
                    <Text style={[type.caption, styles.mute]} numberOfLines={1}>
                      {`${s.gate} · ${ok ? 'Entry logged' : s.outcome}`}
                    </Text>
                  </View>
                  <Text style={[type.mono, styles.mute]}>{formatTime(s.at)}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  content: {
    paddingBottom: space[10],
  },
  viewport: {
    height: 340,
    backgroundColor: colors.viewport,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[4],
  },
  frame: {
    width: FRAME,
    height: FRAME,
  },
  bracket: {
    position: 'absolute',
    width: BRACKET,
    height: BRACKET,
    borderColor: colors.accent,
  },
  tl: { top: 0, left: 0, borderTopWidth: STROKE, borderLeftWidth: STROKE },
  tr: { top: 0, right: 0, borderTopWidth: STROKE, borderRightWidth: STROKE },
  bl: { bottom: 0, left: 0, borderBottomWidth: STROKE, borderLeftWidth: STROKE },
  br: { bottom: 0, right: 0, borderBottomWidth: STROKE, borderRightWidth: STROKE },
  viewportText: {
    color: colors.viewportMute,
  },
  body: {
    paddingHorizontal: gutter,
    paddingTop: space[5],
    gap: space[3],
  },
  actions: {
    flexDirection: 'row',
    gap: space[3],
  },
  flex: {
    flex: 1,
  },
  success: {
    color: colors.success,
  },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: space[3],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
  rowLast: {
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  pressed: {
    opacity: 0.6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  ink: {
    color: colors.ink,
  },
  mute: {
    color: colors.inkMute,
  },
});
