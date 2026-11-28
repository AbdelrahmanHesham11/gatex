import { useLocalSearchParams, useRouter } from 'expo-router';
import { Share2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { Button } from '../../../components/Button';
import { ScreenHeader } from '../../../components/ScreenHeader';
import { StatusPill } from '../../../components/StatusPill';
import { copy, resident } from '../../../data/mock';
import { formatDateTime, formatWindow, passStatus, qrValue } from '../../../lib/format';
import { useApp } from '../../../state/AppContext';
import { colors, gutter, hairline, radius, space, type } from '../../../theme/tokens';

export default function PassDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { getPass, revokePass, now } = useApp();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const pass = id ? getPass(id) : undefined;
  const confirming = pass !== undefined && confirmingId === pass.id;

  useEffect(() => {
    if (!confirmingId) return;
    const t = setTimeout(() => setConfirmingId(null), 4000);
    return () => clearTimeout(t);
  }, [confirmingId]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!pass) {
    return (
      <SafeAreaView edges={['top']} style={styles.safe}>
        <ScreenHeader onBack={goBack} />
        <Text style={[type.caption, styles.mute, styles.center]}>Pass not found.</Text>
      </SafeAreaView>
    );
  }

  const status = passStatus(pass, now);
  const live = status === 'Active';

  const rows: [string, string, string?][] = [
    ['Type', pass.type],
    ['Valid from', formatDateTime(pass.validFrom)],
    ['Valid to', formatDateTime(pass.validTo)],
    ['Gates', pass.gates.length === 4 ? 'All gates' : pass.gates.join(', ')],
    ['Issued', formatDateTime(pass.issuedAt)],
    ['Phone', pass.phone],
  ];
  if (pass.plate) rows.push(['Vehicle', pass.plate.latin, pass.plate.ar]);
  if (pass.usedAt) rows.push(['Checked in', formatDateTime(pass.usedAt)]);

  const share = () =>
    Share.share({
      message: copy.shareMessage(pass.visitor, pass.code, resident.compound, formatWindow(pass.validFrom, pass.validTo)),
    }).catch(() => undefined);

  const revoke = () => {
    if (!confirming) {
      setConfirmingId(pass.id);
      return;
    }
    revokePass(pass.id);
    setConfirmingId(null);
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
      <ScreenHeader onBack={goBack} right={<StatusPill status={status} />} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={[type.title, styles.ink, styles.centerText]}>{pass.visitor}</Text>
          <View style={[styles.qr, !live && styles.dimmed]}>
            <QRCode value={qrValue(pass)} size={220} color={colors.ink} backgroundColor={colors.surface} quietZone={24} />
          </View>
          <Text style={[type.monoLarge, styles.ink, styles.centerText]}>{pass.code}</Text>
          {!live ? (
            <Text style={[type.caption, styles.mute, styles.centerText]}>
              {status === 'Revoked' ? 'Revoked. The gate will deny this code.' : 'This pass is no longer valid.'}
            </Text>
          ) : null}
        </View>

        <View style={styles.dl}>
          {rows.map(([label, value, secondary], i) => (
            <View key={label} style={[styles.dlRow, i > 0 && styles.dlDivider]}>
              <Text style={[type.body, styles.mute]}>{label}</Text>
              <View style={styles.dlValueWrap}>
                <Text style={[type.mono, styles.ink, styles.dlValue]} numberOfLines={2}>
                  {value}
                </Text>
                {secondary ? <Text style={[type.caption, styles.mute, styles.rtl]}>{secondary}</Text> : null}
              </View>
            </View>
          ))}
        </View>

        {pass.notes ? (
          <View style={styles.notes}>
            <Text style={[type.captionStrong, styles.mute]}>Notes</Text>
            <Text style={[type.body, styles.ink]}>{pass.notes}</Text>
          </View>
        ) : null}

        {live ? (
          <View style={styles.actions}>
            <Button label="Share pass" variant="outline" icon={Share2} onPress={share} />
            <Button
              label={confirming ? 'Tap again to revoke' : 'Revoke pass'}
              variant="danger"
              onPress={revoke}
            />
          </View>
        ) : null}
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
    paddingHorizontal: gutter,
    paddingTop: space[2],
    paddingBottom: space[8],
    gap: space[5],
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: hairline,
    borderColor: colors.line,
    paddingTop: space[6],
    paddingBottom: space[6],
    paddingHorizontal: space[4],
    alignItems: 'center',
    gap: space[1],
  },
  qr: {
    marginVertical: space[1],
  },
  dimmed: {
    opacity: 0.25,
  },
  dl: {
    borderTopWidth: hairline,
    borderBottomWidth: hairline,
    borderColor: colors.line,
  },
  dlRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space[4],
    paddingVertical: space[3],
  },
  dlDivider: {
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
  notes: {
    gap: space[1],
  },
  actions: {
    gap: space[1],
  },
  ink: {
    color: colors.ink,
  },
  mute: {
    color: colors.inkMute,
  },
  center: {
    textAlign: 'center',
    paddingVertical: space[10],
  },
  centerText: {
    textAlign: 'center',
  },
});
