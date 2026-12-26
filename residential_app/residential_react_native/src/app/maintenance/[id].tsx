import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { activeUnits, refresh, useAction, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { ios, useTheme } from '@/lib/theme';
import type { JobPage } from '@/lib/types';
import { ltr } from '@/lib/words';
import { Avatar, Button, Card, ErrorNote, Touch } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { Photo } from '@/ui/photo';
import { Load, Screen, Sideways } from '@/ui/screen';
import { Text } from '@/ui/text';
import { call, useOffice } from '@/features/contact';
import { JobTag } from '@/features/job';

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const job = useGet<JobPage>(`/v1/maintenance/${id}`);
  return <Load of={job}>{(j) => <Detail j={j} />}</Load>;
}

function Detail({ j }: { j: JobPage }) {
  const t = useT();
  const c = useTheme();
  const { me, timezone } = useHome();
  const f = useFormat(timezone);
  const { compound, hours } = useOffice();
  const { busy, error, run } = useAction();
  const home = activeUnits(me).find((u) => u.unit_id === j.unit_id);
  const when = (event: string) => j.history.findLast((h) => h.event === event)?.created_at;
  const started = when('in_progress') ?? when('called') ?? j.assigned_at;
  const steps = [
    { title: t.received, sub: f.moment(j.created_at), state: j.status === 'received' ? 'now' : 'done' },
    { title: t.in_progress, sub: j.status === 'received' ? t.startsWhen : started && f.moment(started), state: j.status === 'received' ? 'next' : j.status === 'in_progress' ? 'now' : 'done' },
    { title: t.closed, sub: j.closed_at ? f.moment(j.closed_at) : t.endsWhen, state: j.closed_at ? 'done' : 'next' },
  ] as const;
  const rate = async (stars: number) => { if (await run(() => api.post(`/v1/maintenance/${j.id}/rating`, { stars }))) await refresh('/v1/maintenance'); };
  return (
    <Screen
      onRefresh={() => refresh(`/v1/maintenance/${j.id}`)}
      footer={compound?.office_phone ? <Button testID="call-office" kind="tonal" icon="phone" label={hours ? `${t.callManagement} (${hours})` : t.callManagement} onPress={() => call(compound.office_phone!)} /> : undefined}>
      <View style={{ gap: 6, alignItems: 'flex-start' }}>
        <JobTag status={j.status} />
        <Text kind="title">{j.title || t[j.category]}</Text>
        <Text kind="sub">{f.list(ltr(`#R-${j.request_no}`), t[j.category], home && ltr(home.number))}</Text>
      </View>
      <Text>{j.description}</Text>
      {!!j.photo_file_ids?.length && <Sideways>{j.photo_file_ids.map((id, i) => <Photo key={id} id={id} label={t.requestPhotoLabel(i + 1)} style={[styles.photo, { backgroundColor: c.card }]} />)}</Sideways>}
      <Card>
        {steps.map((s, i) => (
          <View key={s.title} accessible style={styles.step}>
            <View style={{ alignItems: 'center' }}>
              <View style={[styles.dot, s.state === 'done' ? { backgroundColor: c.green } : s.state === 'now' ? { borderWidth: 6, borderColor: c.accent } : { borderWidth: 2, borderColor: c.lineStrong }]}>{s.state === 'done' && <Icon name="check" size={13} color={c.card} bold />}</View>
              {i < 2 && <View style={[styles.bar, { backgroundColor: s.state === 'done' ? c.green : c.lineStrong }]} />}
            </View>
            <View style={{ flex: 1, paddingBottom: i < 2 ? 16 : 0 }}><Text kind="strong" color={s.state === 'next' ? 'text2' : 'text'}>{s.title}</Text>{s.sub && <Text kind="small">{s.sub}</Text>}</View>
          </View>
        ))}
      </Card>
      {j.technician && <Card style={styles.tech}><Avatar name={j.technician} size={46} /><View><Text kind="strong">{j.technician}</Text><Text kind="sub">{t.technician}</Text></View></Card>}
      {j.status === 'closed' && (
        <Card style={{ alignItems: 'center', gap: 8 }}>
          <Text kind="heading" center>{t.rateTitle}</Text>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row' }}>
            {[1, 2, 3, 4, 5].map((n) => {
              const on = n <= (j.rating ?? 0);
              return <Touch key={n} testID={`star-${n}`} disabled={!!j.rating || busy} onPress={() => void rate(n)} accessibilityLabel={t.stars(n)} accessibilityRole="radio" accessibilityState={{ selected: j.rating === n, checked: j.rating === n }} style={styles.star}><Icon name={on ? 'starFull' : 'star'} size={30} color={on ? c.accent : ios ? c.disabled : c.lineStrong} /></Touch>;
            })}
          </View>
          <Text kind="sub" center>{j.rating ? t.rateThanks : t.rateHint}</Text>
          <ErrorNote>{error}</ErrorNote>
        </Card>
      )}
    </Screen>
  );
}
const styles = StyleSheet.create({
  photo: { width: 128, height: 128, borderRadius: 18 },
  step: { flexDirection: 'row', gap: 12 },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  bar: { width: 2, flex: 1, minHeight: 12 },
  tech: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  star: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
