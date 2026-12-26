import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { refresh, useHome, usePages } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import type { Post, PostKind } from '@/lib/types';
import { Chip, Empty, Touch } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { Load, Screen, Sideways } from '@/ui/screen';
import { Text } from '@/ui/text';
import { kindLook } from '@/features/post-kind';

const kinds = ['announcement', 'event', 'mall_news', 'neighbour'] as const;

export default function Community() {
  const t = useT();
  const { id } = useHome();
  const [kind, setKind] = useState<PostKind | null>(null);
  const posts = usePages<Post>(`/v1/posts?unit_id=${id}${kind ? `&kind=${kind}` : ''}`, 'posts');
  return (
    <Screen onRefresh={() => refresh('/v1/posts')} onEnd={posts.more} gap={12}>
      <Sideways>
        <Chip testID="kind-all" label={t.all} on={!kind} onPress={() => setKind(null)} />
        {kinds.map((k) => <Chip key={k} testID={`kind-${k}`} label={t[k]} on={k === kind} onPress={() => setKind(k)} />)}
      </Sideways>
      <Load of={{ ...posts, data: posts.items }}>
        {(items) => (items.length ? items.map((p) => <PostCard key={p.id} p={p} />) : <Empty icon="news" title={t.noPosts} body={t.noPostsBody} />)}
      </Load>
    </Screen>
  );
}

function PostCard({ p }: { p: Post }) {
  const t = useT();
  const c = useTheme();
  const { timezone } = useHome();
  const f = useFormat(timezone);
  const { icon, tone } = kindLook[p.kind];
  const when = p.event_at ? f.moment(p.event_at) : f.ago(p.published_at ?? p.created_at);
  return (
    <Touch testID={`post-${p.id}`} onPress={() => router.push(`/posts/${p.id}`)} accessibilityLabel={[t[p.kind], f.pick(p, 'title'), when].join(', ')} style={[styles.card, { backgroundColor: c.card, borderColor: c.line }]}>
      <View style={[styles.icon, { backgroundColor: c[`${tone}Soft`] }]}><Icon name={icon} size={24} color={c[tone]} /></View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.meta}><Text kind="tag" color={c[tone]}>{t[p.kind]}</Text><Text kind="small">{when}</Text></View>
        <Text kind="strong">{f.pick(p, 'title')}</Text>
        <Text kind="sub" numberOfLines={2}>{f.pick(p, 'body')}</Text>
      </View>
      {!p.read && <View style={[styles.dot, { backgroundColor: c.accent }]} />}
    </Touch>
  );
}
const styles = StyleSheet.create({
  card: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 14, flexDirection: 'row', gap: 12 },
  icon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 5 },
});
