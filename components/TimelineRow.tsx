import { StyleSheet, Text, View } from 'react-native';
import { colors, hairline, space, type } from '../theme/tokens';

interface Props {
  time: string;
  title: string;
  detail?: string;
  upcoming?: boolean;
  last?: boolean;
  tone?: 'default' | 'danger';
}

export function TimelineRow({ time, title, detail, upcoming, last, tone = 'default' }: Props) {
  return (
    <View style={[styles.row, last && styles.last]}>
      <Text style={[type.mono, styles.time, upcoming && styles.mute]}>{time}</Text>
      <View style={styles.body}>
        <Text style={[type.body, styles.title, tone === 'danger' && styles.danger]} numberOfLines={1}>
          {title}
        </Text>
        {detail ? (
          <Text style={[type.caption, styles.mute]} numberOfLines={1}>
            {upcoming ? `Upcoming · ${detail}` : detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space[4],
    paddingVertical: space[3],
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
  last: {
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  time: {
    width: 48,
    color: colors.ink,
    paddingTop: 1,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: colors.ink,
  },
  danger: {
    color: colors.danger,
  },
  mute: {
    color: colors.inkMute,
  },
});
