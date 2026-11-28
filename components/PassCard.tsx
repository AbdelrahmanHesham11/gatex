import { ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import type { Pass } from '../data/mock';
import { formatWindow, qrValue } from '../lib/format';
import { colors, hairline, icon, radius, space, type } from '../theme/tokens';
import { Pill } from './StatusPill';

interface Props {
  pass: Pass;
  onPress: () => void;
}

export function PassCard({ pass, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Pass for ${pass.visitor}, code ${pass.code}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        <View style={styles.info}>
          <Pill label={pass.type} tone="accent" />
          <Text style={[type.title, styles.name]} numberOfLines={2}>
            {pass.visitor}
          </Text>
          <Text style={[type.monoSmall, styles.mute]}>{formatWindow(pass.validFrom, pass.validTo)}</Text>
          <Text style={[type.caption, styles.mute]} numberOfLines={1}>
            {pass.gates.join(' · ')}
          </Text>
        </View>
        <View style={styles.qr}>
          <QRCode value={qrValue(pass)} size={96} color={colors.ink} backgroundColor={colors.surface} quietZone={0} />
        </View>
      </View>
      <View style={styles.footer}>
        <Text style={[type.caption, styles.mute]}>Pass code</Text>
        <View style={styles.codeRow}>
          <Text style={[type.mono, styles.code]}>{pass.code}</Text>
          <ChevronRight size={icon.size} color={colors.inkMute} strokeWidth={icon.stroke} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: hairline,
    borderColor: colors.line,
  },
  pressed: {
    backgroundColor: colors.paper,
  },
  top: {
    flexDirection: 'row',
    padding: space[4],
    gap: space[4],
  },
  info: {
    flex: 1,
    gap: space[2],
  },
  name: {
    color: colors.ink,
    marginTop: space[1],
  },
  mute: {
    color: colors.inkMute,
  },
  qr: {
    width: 96,
    height: 96,
    alignSelf: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: hairline,
    borderTopColor: colors.line,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
  },
  code: {
    color: colors.ink,
    letterSpacing: 2,
  },
});
