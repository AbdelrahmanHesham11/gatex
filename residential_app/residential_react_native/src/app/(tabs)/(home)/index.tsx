import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { activeUnits, refresh, switchHome, useErrorText, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useSettings } from '@/lib/settings';
import { brown, ios, useTheme } from '@/lib/theme';
import type { HomeInfo } from '@/lib/types';
import { ltr } from '@/lib/words';
import { choose, say } from '@/ui/ask';
import { Avatar, Empty, Note, RoundButton, Touch } from '@/ui/basics';
import { Icon, type IconName } from '@/ui/icon';
import { Load, Screen, Sideways } from '@/ui/screen';
import { Text } from '@/ui/text';
import { kindLook } from '@/features/post-kind';

export default function Home() {
  const { t } = useSettings();
  const { me, home, id, unit, timezone, staff } = useHome();
  const f = useFormat(timezone);
  const text = useErrorText();
  const info = useGet<HomeInfo>(`/v1/units/${id}/home`);
  const units = activeUnits(me);
  if (!home) return null;

  async function change() {
    const picked = await choose(t.yourApartments, units.map((u) => ({ id: String(u.unit_id), label: `${ltr(u.number)}, ${u.compound}`, icon: u.unit_id === id ? ('check' as const) : ('home' as const) })), t.cancel);
    if (picked && Number(picked) !== id) await switchHome(Number(picked)).catch((e) => say(text(e)));
  }
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hour12: false }).format(new Date()));
  const actions: { icon: IconName; label: string; to: Href; hidden?: boolean }[] = [
    { icon: 'id', label: t.digitalId, to: '/digital-id' },
    { icon: 'repair', label: t.maintenance, to: '/maintenance' },
    { icon: 'calendar', label: t.bookings, to: '/bookings' },
    { icon: 'money', label: t.payments, to: `/fees/${id}`, hidden: staff },
    { icon: 'news', label: t.community, to: '/posts' },
  ];
  return (
    <Screen top tab onRefresh={() => refresh('/v1/units', '/v1/me')}>
      <View style={styles.top}>
        <Avatar name={home.full_name} photo={unit?.me.photo_file_id} size={50} />
        <Touch
          testID="switch-home" disabled={units.length < 2} onPress={() => void change()} style={styles.who}
          accessibilityLabel={[home.full_name, home.number, home.compound, units.length > 1 && t.switchApartment].filter(Boolean).join(', ')}>
          <Text kind="small">{hour < 12 ? t.morning : hour < 17 ? t.afternoon : t.evening}</Text>
          <View style={styles.name}>
            <Text kind="heading" accessibilityRole="text" numberOfLines={1}>{home.full_name}</Text>
            {units.length > 1 && <Icon name="down" size={15} bold />}
          </View>
          <Text kind="small" color="accent" numberOfLines={1} style={{ fontWeight: '500' }}>{f.list(ltr(home.number), home.compound)}</Text>
        </Touch>
        <View>
          <RoundButton testID="notifications" icon="bell" label={info.data?.unread ? t.unread(info.data.unread) : t.notifications} onPress={() => router.push('/notifications')} />
          {!!info.data?.unread && <Dot />}
        </View>
      </View>

      <Load of={info}>
        {(info) => (
          <>
            {info.news?.length ? <News news={info.news} ago={f.ago} /> : <Note tone="grey" icon="news" title={t.noNews}>{t.noNewsBody}</Note>}
            <View style={{ gap: 10 }}>
              <Text kind="heading">{t.quickActions}</Text>
              <Sideways>
                {actions.filter((a) => !a.hidden).map((a, i) => <Action key={a.label} {...a} first={i === 0} />)}
              </Sideways>
            </View>
            <View style={{ gap: 10 }}>
              <View style={styles.between}>
                <Text kind="heading">{t.around(home.compound)}</Text>
                <Touch testID="see-all" onPress={() => router.push('/posts')} hitSlop={12} style={styles.link}><Text kind="sub" color="accent" style={{ fontWeight: '600' }}>{t.seeAll}</Text></Touch>
              </View>
              {info.around?.length
                ? <Sideways gap={10}>{info.around.map((p) => <Around key={p.id} post={p} when={p.event_at ? f.moment(p.event_at) : f.ago(p.published_at)} />)}</Sideways>
                : <Empty icon="news" title={t.noPosts} body={t.noPostsBody} />}
            </View>
          </>
        )}
      </Load>
    </Screen>
  );
}

const Dot = () => { const c = useTheme(); return <View pointerEvents="none" style={[styles.dot, { backgroundColor: c.accent, borderColor: c.card }]} />; };

/** The arch from the design. Swipe for the next one. */
function News({ news, ago }: { news: NonNullable<HomeInfo['news']>; ago: (time: string) => string }) {
  const { t, rtl } = useSettings();
  const c = useTheme();
  const width = useWindowDimensions().width - 32;
  const [page, setPage] = useState(0);
  return (
    <View style={styles.arch}>
      <ScrollView
        key={String(rtl)} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => { const p = Math.round(e.nativeEvent.contentOffset.x / width); setPage(rtl && ios ? news.length - 1 - p : p); }}>
        {news.map((n) => (
          <View key={n.id} style={{ width, padding: 20, paddingTop: 26 }}>
            <Megaphone accent={c.accent} rtl={rtl} />
            <View style={styles.source}>
              <View style={styles.pill}><Text kind="tag" color={brown.text}>{t.fromManagement}</Text></View>
              <Text kind="small" color={brown.text2}>{ago(n.published_at)}</Text>
            </View>
            <Text kind="title" color={brown.text} numberOfLines={3} style={styles.newsTitle}>{n.title}</Text>
            <Text kind="sub" color={brown.text2} numberOfLines={3} style={{ marginTop: 8, marginEnd: 70 }}>{n.body}</Text>
            <View style={{ flex: 1, minHeight: 16 }} />
            <Touch testID={`news-${n.id}`} accessibilityLabel={`${t.readMore}: ${n.title}`} onPress={() => router.push(`/posts/${n.id}`)} style={styles.read}>
              <Text kind="strong" color="#1C1B1A">{t.readMore}</Text>
            </Touch>
          </View>
        ))}
      </ScrollView>
      {news.length > 1 && (
        <View style={styles.dots} accessible={false}>
          {news.map((n, i) => <View key={n.id} style={[styles.pageDot, { backgroundColor: i === page ? brown.text : 'rgba(247,241,232,0.4)', width: i === page ? 18 : 6 }]} />)}
        </View>
      )}
    </View>
  );
}

function Megaphone({ accent, rtl }: { accent: string; rtl: boolean }) {
  const line = { stroke: '#2A1C14', strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  return (
    <Svg width={92} height={85} viewBox="0 0 104 96" fill="none" accessible={false} style={[styles.megaphone, rtl && { transform: [{ scaleX: -1 }] }]}>
      <Path d="M22 40l46-22v60L22 56z" fill={accent} {...line} />
      <Rect x={10} y={38} width={14} height={20} rx={4} fill="#E8D9C4" {...line} />
      <Path d="M28 58l6 22h10l-4-17" fill="#E8D9C4" {...line} />
      <Circle cx={40} cy={42} r={2.6} fill="#2A1C14" /><Circle cx={52} cy={37} r={2.6} fill="#2A1C14" />
      <Path d="M42 50c4 2 9 0 11-4" {...line} />
      <Path d="M80 30l12-8M82 48h14M80 66l12 8" {...line} stroke="#E3D3C2" />
    </Svg>
  );
}

function Action({ icon, label, to, first }: { icon: IconName; label: string; to: Href; first: boolean }) {
  const c = useTheme();
  return (
    <Touch testID={`action-${icon}`} onPress={() => router.push(to)} accessibilityLabel={label} style={[styles.action, { backgroundColor: c.card, borderColor: first ? c.accent : c.line }]}>
      <Icon name={icon} size={26} color={first ? c.accent : c.text} />
      <Text kind="small" color="text" center numberOfLines={2} maxFontSizeMultiplier={1.3}>{label}</Text>
    </Touch>
  );
}

function Around({ post, when }: { post: NonNullable<HomeInfo['around']>[number]; when: string }) {
  const c = useTheme();
  const { t } = useSettings();
  const { icon, tone } = kindLook[post.kind];
  return (
    <Touch testID={`post-${post.id}`} onPress={() => router.push(`/posts/${post.id}`)} accessibilityLabel={[t[post.kind], post.title, when].join(', ')} style={[styles.around, { backgroundColor: c.card, borderColor: c.line }]}>
      <View style={[styles.aroundIcon, { backgroundColor: c[`${tone}Soft`] }]}><Icon name={icon} size={27} color={c[tone]} /></View>
      <View style={styles.aroundText}>
        <Text kind="tag" color={c[tone]} style={{ fontSize: 12 }}>{t[post.kind]}</Text>
        <Text kind="strong" numberOfLines={2} style={{ fontSize: 14.5, lineHeight: 19 }}>{post.title}</Text>
        <Text kind="small" numberOfLines={1}>{when}</Text>
      </View>
    </Touch>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  who: { flex: 1, borderRadius: 12 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { position: 'absolute', top: 10, end: 10, width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  link: { minHeight: 32, justifyContent: 'center', borderRadius: 8 },
  arch: { backgroundColor: brown.bg, overflow: 'hidden', borderTopLeftRadius: 70, borderTopRightRadius: 70, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, borderCurve: 'continuous' },
  source: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  pill: { backgroundColor: brown.soft, borderRadius: 13, paddingHorizontal: 10, paddingVertical: 4 },
  newsTitle: { marginTop: 14, marginEnd: 84 },
  megaphone: { position: 'absolute', top: 56, end: 10 },
  read: { alignSelf: 'flex-start', minHeight: 48, borderRadius: 24, paddingHorizontal: 22, justifyContent: 'center', backgroundColor: '#F7F1E8' },
  dots: { position: 'absolute', bottom: 40, end: 22, flexDirection: 'row', gap: 6 },
  pageDot: { height: 6, borderRadius: 3 },
  action: { width: 96, minHeight: 92, borderRadius: 18, borderWidth: 1, padding: 8, alignItems: 'center', justifyContent: 'center', gap: 8 },
  around: { width: 262, minHeight: 100, borderRadius: 18, borderWidth: 1, flexDirection: 'row' },
  aroundIcon: { width: 70, alignItems: 'center', justifyContent: 'center' },
  aroundText: { flex: 1, paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center', gap: 2 },
});
