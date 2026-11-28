import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chip } from '../../components/Field';
import { RoleToggle, ScreenHeader } from '../../components/ScreenHeader';
import { StatusPill } from '../../components/StatusPill';
import { copy, PASS_TYPES, resident, type Pass, type PassType } from '../../data/mock';
import { formatDateTime, monthKey, monthLabel, passStatus } from '../../lib/format';
import { useApp } from '../../state/AppContext';
import { colors, gutter, hairline, space, type } from '../../theme/tokens';

type Filter = PassType | 'All';
const FILTERS: Filter[] = ['All', ...PASS_TYPES];
const toFilter = (v?: string): Filter | undefined => FILTERS.find((f) => f === v);

export default function HistoryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string; k?: string }>();
  const { passes, now } = useApp();
  const [filter, setFilter] = useState<Filter>(() => toFilter(params.type) ?? 'All');
  const [appliedKey, setAppliedKey] = useState(params.k);

  if (params.k !== appliedKey) {
    setAppliedKey(params.k);
    const next = toFilter(params.type);
    if (next) setFilter(next);
  }

  const sections = useMemo(() => {
    const visible = passes
      .filter((p) => filter === 'All' || p.type === filter)
      .sort((a, b) => b.issuedAt - a.issuedAt);
    const groups = new Map<string, { title: string; data: Pass[] }>();
    for (const p of visible) {
      const key = monthKey(p.issuedAt);
      if (!groups.has(key)) groups.set(key, { title: monthLabel(p.issuedAt, now), data: [] });
      groups.get(key)!.data.push(p);
    }
    return [...groups.values()];
  }, [passes, filter, now]);

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScreenHeader context={`${resident.compound} · ${resident.unit}`} right={<RoleToggle />} />
      <View style={styles.titleRow}>
        <Text style={[type.display, styles.ink]}>History</Text>
      </View>
      <View style={styles.filters}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {FILTERS.map((f) => (
            <Chip key={f} label={f} selected={f === filter} onPress={() => setFilter(f)} />
          ))}
        </ScrollView>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(p) => p.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={sections.length === 0 ? styles.emptyContainer : styles.list}
        renderSectionHeader={({ section }) => (
          <Text style={[type.overline, styles.mute, styles.sectionHeader]}>{section.title}</Text>
        )}
        renderItem={({ item, index, section }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/pass/${item.id}`)}
            style={({ pressed }) => [
              styles.row,
              index === section.data.length - 1 && styles.rowLast,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.rowBody}>
              <Text style={[type.body, styles.ink]} numberOfLines={1}>
                {item.visitor}
              </Text>
              <Text style={[type.monoSmall, styles.mute]} numberOfLines={1}>
                {`${formatDateTime(item.validFrom)} · ${item.type}`}
              </Text>
            </View>
            <StatusPill status={passStatus(item, now)} style={styles.pill} />
          </Pressable>
        )}
        ListEmptyComponent={
          <Text style={[type.caption, styles.mute, styles.empty]}>
            {filter === 'All' ? copy.historyEmpty : copy.historyEmptyFiltered}
          </Text>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  titleRow: {
    paddingHorizontal: gutter,
    paddingTop: space[2],
    paddingBottom: space[3],
  },
  filters: {
    paddingBottom: space[2],
  },
  filterRow: {
    paddingHorizontal: gutter,
    gap: space[2],
  },
  list: {
    paddingHorizontal: gutter,
    paddingBottom: space[10],
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: gutter,
  },
  sectionHeader: {
    marginTop: space[5],
    marginBottom: space[2],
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
  rowBody: {
    flex: 1,
    gap: 2,
  },
  pill: {
    alignSelf: 'center',
  },
  ink: {
    color: colors.ink,
  },
  mute: {
    color: colors.inkMute,
  },
  empty: {
    textAlign: 'center',
  },
});
