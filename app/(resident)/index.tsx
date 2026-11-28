import { useRouter } from 'expo-router';
import { History, Package, Plus } from 'lucide-react-native';
import { useMemo, type ComponentType } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PassCard } from '../../components/PassCard';
import { RoleToggle, ScreenHeader } from '../../components/ScreenHeader';
import { TimelineRow } from '../../components/TimelineRow';
import { copy, resident } from '../../data/mock';
import { formatDay, formatTime, isSameDay, passStatus } from '../../lib/format';
import { useApp } from '../../state/AppContext';
import { colors, gutter, hairline, icon, radius, space, type } from '../../theme/tokens';

interface Action {
  label: string;
  icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  onPress: () => void;
}

export default function Home() {
  const router = useRouter();
  const { passes, timeline, now } = useApp();

  const active = useMemo(() => passes.filter((p) => passStatus(p, now) === 'Active'), [passes, now]);
  const today = useMemo(() => timeline.filter((e) => isSameDay(e.at, now)), [timeline, now]);
  const featured = active[0];

  const actions: Action[] = [
    { label: 'New Pass', icon: Plus, onPress: () => router.push('/new-pass') },
    { label: 'Deliveries', icon: Package, onPress: () => router.push({ pathname: '/history', params: { type: 'Delivery', k: String(Date.now()) } }) },
    { label: 'History', icon: History, onPress: () => router.push({ pathname: '/history', params: { type: 'All', k: String(Date.now()) } }) },
  ];

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScreenHeader context={`${resident.compound} · ${resident.unit}`} right={<RoleToggle />} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.sectionHead}>
          <Text style={[type.overline, styles.mute]}>Active pass</Text>
          {active.length > 1 ? (
            <Pressable hitSlop={8} onPress={() => router.push({ pathname: '/history', params: { type: 'All', k: String(Date.now()) } })}>
              <Text style={[type.captionStrong, styles.link]}>{`${active.length} active`}</Text>
            </Pressable>
          ) : null}
        </View>

        {featured ? (
          <PassCard pass={featured} onPress={() => router.push(`/pass/${featured.id}`)} />
        ) : (
          <View style={styles.emptyCard}>
            <Text style={[type.caption, styles.mute]}>{copy.noActivePass}</Text>
          </View>
        )}

        <View style={styles.actions}>
          {actions.map((a) => (
            <Pressable
              key={a.label}
              accessibilityRole="button"
              onPress={a.onPress}
              style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            >
              <a.icon size={icon.size} color={colors.ink} strokeWidth={icon.stroke} />
              <Text style={[type.caption, styles.ink]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.sectionHead}>
          <Text style={[type.overline, styles.mute]}>Today</Text>
          <Text style={[type.monoSmall, styles.mute]}>{formatDay(now)}</Text>
        </View>

        {today.length === 0 ? (
          <Text style={[type.caption, styles.mute, styles.center]}>{copy.todayEmpty}</Text>
        ) : (
          <View>
            {today.map((e, i) => (
              <TimelineRow
                key={e.id}
                time={formatTime(e.at)}
                title={e.title}
                detail={e.detail}
                upcoming={e.kind === 'expected' && e.at > now}
                tone={e.kind === 'denied' ? 'danger' : 'default'}
                last={i === today.length - 1}
              />
            ))}
          </View>
        )}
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
    paddingBottom: space[10],
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: space[4],
    marginBottom: space[3],
  },
  mute: {
    color: colors.inkMute,
  },
  ink: {
    color: colors.ink,
  },
  link: {
    color: colors.accent,
  },
  center: {
    textAlign: 'center',
    paddingVertical: space[6],
  },
  emptyCard: {
    height: 128,
    borderRadius: radius.card,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    marginTop: space[4],
    marginBottom: space[2],
  },
  action: {
    flex: 1,
    alignItems: 'center',
    gap: space[2],
    paddingVertical: space[3],
    borderRadius: radius.card,
  },
  pressed: {
    backgroundColor: colors.accentSoft,
  },
});
