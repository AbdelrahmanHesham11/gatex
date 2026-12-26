import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useAction, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { brown } from '@/lib/theme';
import type { PostPage } from '@/lib/types';
import { Button, Detail, ErrorNote, Group } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { Photo } from '@/ui/photo';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { kindLook } from '@/features/post-kind';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const post = useGet<PostPage>(`/v1/posts/${id}`);
  return <Load of={post}>{(p) => <Post p={p} />}</Load>;
}

function Post({ p }: { p: PostPage }) {
  const t = useT();
  const { home, timezone } = useHome();
  const f = useFormat(timezone);
  const { busy, error, run } = useAction();
  const action = f.pick(p, 'action_label');
  const read = async () => { if (await run(() => api.post(`/v1/posts/${p.id}/read`))) await refresh('/v1/posts', '/v1/units'); };
  return (
    <Screen
      footer={!p.mine ? <>
        <ErrorNote>{error}</ErrorNote>
        {p.action_url && !!action && <Button testID="post-action" label={action} onPress={() => void WebBrowser.openBrowserAsync(p.action_url!)} />}
        <Button testID="got-it" kind={p.action_url ? 'text' : 'primary'} icon={p.read ? 'check' : undefined} label={p.read ? t.seen : t.gotIt} onPress={() => void read()} busy={busy} disabled={p.read} />
      </> : undefined}>
      <View style={styles.top}>
        {p.photo_file_id ? <Photo id={p.photo_file_id} style={StyleSheet.absoluteFill} /> : <Icon name={kindLook[p.kind].icon} size={64} color="#E8D9C4" />}
      </View>
      <View style={{ gap: 6 }}>
        <Text kind="small" color="accent" style={{ fontWeight: '600' }}>{f.list(f.pick(p, 'tag') || t[p.kind], p.published_at && f.moment(p.published_at))}</Text>
        <Text kind="title" style={{ fontSize: 29 }}>{f.pick(p, 'title')}</Text>
        <Text kind="sub">{p.kind === 'neighbour' ? p.author : f.list(t.fromManagement, home?.compound)}</Text>
      </View>
      <Text selectable style={{ fontSize: 17, lineHeight: 26 }}>{f.pick(p, 'body')}</Text>
      <Group>
        {p.event_at && <Detail label={t.when} value={f.moment(p.event_at)} />}
        {p.details.map((d) => <Detail key={d.label_en} label={f.pick(d, 'label')} value={f.pick(d, 'value')} />)}
      </Group>
    </Screen>
  );
}
const styles = StyleSheet.create({ top: { height: 170, borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: brown.bg, alignItems: 'center', justifyContent: 'center' } });
