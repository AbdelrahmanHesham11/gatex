import * as Brightness from 'expo-brightness';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { brown, ios, paper } from '@/lib/theme';
import type { DigitalId, Scan } from '@/lib/types';
import { ltr } from '@/lib/words';
import { Avatar, Note } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

/** Full brightness while this is open and in front, then back to what it was. */
function useBright() {
  useFocusEffect(useCallback(() => {
    let before: number | undefined;
    let here = true;
    const up = async () => {
      if (ios) before ??= await Brightness.getBrightnessAsync();
      if (here) await Brightness.setBrightnessAsync(1);
    };
    const down = async () => {
      if (!ios) await Brightness.restoreSystemBrightnessAsync(); // Android changes it for this app only
      else if (before !== undefined) await Brightness.setBrightnessAsync(before);
    };
    up().catch(() => {});
    const state = AppState.addEventListener('change', (s) => void (s === 'active' ? up() : down()).catch(() => {}));
    return () => { here = false; state.remove(); down().catch(() => {}); };
  }, []));
}

export default function DigitalIdScreen() {
  const t = useT();
  const { home, id, timezone, unit } = useHome();
  const f = useFormat(timezone);
  useKeepAwake();
  useBright();
  const path = `/v1/digital-id?unit_id=${id}`;
  const card = useGet<DigitalId>(path);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(timer); }, []);

  const codes = card.data?.codes ?? [];
  // The first code was good when it arrived. If this phone's clock says otherwise, the clock is wrong.
  const arrived = card.dataUpdatedAt;
  const wrongBy = codes[0] && (arrived < Date.parse(codes[0].from) || arrived >= Date.parse(codes[0].until)) ? Date.parse(codes[0].from) - arrived : 0;
  const time = now + wrongBy;
  const code = codes.find((x) => time < Date.parse(x.until));
  const needMore = !!card.data && (!code || code === codes.at(-1));
  const { refetch } = card;
  // One code ahead, so a slow moment at the gate doesn't show an empty card
  useEffect(() => {
    if (!needMore) return;
    void refetch();
    const timer = setInterval(() => void refetch(), 5000);
    return () => clearInterval(timer);
  }, [needMore, refetch]);

  const scan = useGetEvery<{ scan: Scan | null }>(`/v1/digital-id/last-scan?unit_id=${id}`);
  const first = useRef<number | null | undefined>(undefined);
  const latest = scan.data?.scan;
  const [fresh, setFresh] = useState<Scan | null>(null);
  useEffect(() => {
    if (latest === undefined) return;
    if (first.current === undefined) { first.current = latest?.id ?? null; return; }
    if (latest && latest.id !== first.current) {
      first.current = latest.id;
      setFresh(latest);
      void Haptics.notificationAsync(latest.accepted ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    }
  }, [latest]);

  const seconds = code ? Math.max(0, Math.ceil((Date.parse(code.until) - time) / 1000)) : 0;
  if (!home) return null;
  return (
    <Screen>
      {fresh && <Note tone={fresh.accepted ? 'green' : 'red'} icon={fresh.accepted ? 'check' : 'error'} title={fresh.accepted ? t.scanned : t.scanRefused}>{f.list(fresh.gate, f.clock(fresh.occurred_at))}</Note>}
      <Load of={card}>
        {(d) => (
          <View style={styles.card}>
            <View style={styles.head}>
              <Avatar name={d.full_name} photo={unit?.me.photo_file_id} size={52} />
              <View style={{ flex: 1 }}>
                <Text kind="heading" color={brown.text}>{d.full_name}</Text>
                <Text kind="small" color={brown.text2}>{f.list(t[d.role], ltr(home.number), home.compound)}</Text>
              </View>
              <View style={styles.badge}><Text kind="tag" color={brown.text}>{t.resident}</Text></View>
            </View>
            <View style={styles.body}>
              <View accessible accessibilityRole="image" accessibilityLabel={t.digitalIdCode} style={styles.qr}>
                {code && <QRCode value={code.code} size={216} backgroundColor="#FFFFFF" color="#1C1B1A" ecl="M" />}
              </View>
              <Text kind="strong" color={paper.text} style={{ fontVariant: ['tabular-nums'] }}>{t.newCodeIn(`0:${String(seconds).padStart(2, '0')}`)}</Text>
              <Text kind="small" color={paper.text2}>{t.screenshots}</Text>
            </View>
            <View style={styles.foot}><Icon name="shield" size={18} color={paper.text2} /><Text kind="sub" color={paper.text2}>{t.allGates}</Text></View>
          </View>
        )}
      </Load>
      <Text kind="sub" center style={{ paddingHorizontal: 12 }}>{t.brightNote}</Text>
    </Screen>
  );
}

function useGetEvery<T>(path: string) {
  const query = useGet<T>(path);
  const { refetch } = query;
  useEffect(() => { const timer = setInterval(() => void refetch(), 4000); return () => clearInterval(timer); }, [refetch]);
  return query;
}

const styles = StyleSheet.create({
  card: { backgroundColor: paper.bg, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden' },
  head: { backgroundColor: brown.bg, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { backgroundColor: brown.soft, borderRadius: 13, paddingHorizontal: 10, paddingVertical: 4 },
  body: { alignItems: 'center', gap: 4, paddingVertical: 22, paddingHorizontal: 16 },
  qr: { width: 248, height: 248, borderRadius: 24, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  foot: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingVertical: 14, borderTopWidth: 1, borderTopColor: paper.line },
});
