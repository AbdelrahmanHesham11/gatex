import { useQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { activeUnits, currentUnit, queries, refresh, switchHome, useMe, usePages } from '@/lib/data';
import { dayIn, useFormat } from '@/lib/format';
import { openLink } from '@/lib/links';
import { askForPush, pushState } from '@/lib/push';
import { useT } from '@/lib/settings';
import { ios, useTheme } from '@/lib/theme';
import type { Notice } from '@/lib/types';
import { Button, Chip, Empty, Note, SectionTitle, Touch } from '@/ui/basics';
import { Icon, type IconName } from '@/ui/icon';
import { Load, Screen, Sideways } from '@/ui/screen';
import { Text } from '@/ui/text';

const tabs = ['gate', 'maintenance', 'community'] as const;
const look: Record<Notice['topic'], IconName> = { gate: 'ticket', request: 'repair', news: 'news', money: 'money', profile: 'person' };

export default function Notifications() {
  const t = useT();
  const f = useFormat();
  const [tab, setTab] = useState<(typeof tabs)[number] | null>(null);
  const notices = usePages<Notice>(`/v1/notifications?${tab ? `tab=${tab}` : ''}`, 'notifications');
  const push = useQuery({ queryKey: ['push'], queryFn: pushState, staleTime: 0 });
  const items = notices.items ?? [];
  const days = [...new Set(items.map((n) => dayIn('Africa/Cairo', new Date(n.created_at))))];
  const unread = items.some((n) => !n.read_at);
  const readAll = () => void api.post('/v1/notifications/read').then(() => refresh('/v1/notifications', '/v1/units')).catch(() => {});
  const names = { gate: t.topicGate, maintenance: t.maintenance, community: t.topicCommunity };
  return (
    <Screen onRefresh={() => refresh('/v1/notifications')} onEnd={notices.more} gap={12}>
      {ios && unread && <Stack.Toolbar placement="right"><Stack.Toolbar.Button icon="checkmark" accessibilityLabel={t.markAllRead} onPress={readAll} /></Stack.Toolbar>}
      <Sideways>
        <Chip label={t.all} on={!tab} onPress={() => setTab(null)} />
        {tabs.map((x) => <Chip key={x} testID={`tab-${x}`} label={names[x]} on={x === tab} onPress={() => setTab(x)} />)}
      </Sideways>
      {!ios && unread && <View style={{ alignItems: 'flex-end' }}><Button testID="read-all" small kind="text" label={t.markAllRead} onPress={readAll} /></View>}
      {(push.data === 'ask' || push.data === 'blocked') && (
        <Note tone="accent" icon="bell" title={t.turnOnTitle} action={
          <View style={{ alignItems: 'flex-start', marginTop: 4 }}>
            <Button small label={push.data === 'ask' ? t.turnOn : t.openSettings} onPress={() => void (push.data === 'ask' ? askForPush() : Linking.openSettings()).finally(() => queries.invalidateQueries({ queryKey: ['push'] })).catch(() => {})} />
          </View>}>{t.turnOnBody}</Note>
      )}
      <Load of={{ ...notices, data: notices.items }}>
        {(items) => items.length
          ? days.map((d) => <View key={d}><SectionTitle>{f.day(d)}</SectionTitle><View style={{ gap: 2 }}>{items.filter((n) => dayIn('Africa/Cairo', new Date(n.created_at)) === d).map((n) => <Line key={n.id} n={n} time={f.clock(n.created_at)} />)}</View></View>)
          : <Empty icon="bell" title={t.allCaughtUp} body={t.allCaughtUpBody} />}
      </Load>
    </Screen>
  );
}

function Line({ n, time }: { n: Notice; time: string }) {
  const c = useTheme();
  const { data: me } = useMe();
  async function open() {
    if (!n.read_at) void api.post('/v1/notifications/read', { ids: [n.id] }).then(() => refresh('/v1/notifications', '/v1/units')).catch(() => {});
    // It may be about another home than the one on screen
    const home = activeUnits(me).find((u) => u.compound_id === n.compound_id);
    if (home && currentUnit(me)?.compound_id !== n.compound_id) await switchHome(home.unit_id).catch(() => {});
    if (n.link) await openLink(n.link);
  }
  return (
    <Touch testID={`notice-${n.id}`} onPress={() => void open()} accessibilityLabel={[n.title, n.body, time].filter(Boolean).join(', ')} style={[styles.line, !n.read_at && { backgroundColor: c.card }]}>
      <View style={[styles.icon, { backgroundColor: n.read_at ? c.selected : c.accentSoft }]}><Icon name={look[n.topic]} size={20} color={n.read_at ? c.text2 : c.accent} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text kind={n.read_at ? 'body' : 'strong'} style={{ fontSize: 15.5 }}>{n.title}</Text>
        {!!n.body && <Text kind="sub">{n.body}</Text>}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}><Text kind="small">{time}</Text>{!n.read_at && <View style={[styles.dot, { backgroundColor: c.accent }]} />}</View>
    </Touch>
  );
}
const styles = StyleSheet.create({
  line: { borderRadius: 18, padding: 12, flexDirection: 'row', gap: 12 },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5 },
});
