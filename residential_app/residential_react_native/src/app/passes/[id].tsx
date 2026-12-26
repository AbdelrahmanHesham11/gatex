import { router, useLocalSearchParams } from 'expo-router';
import { Share, StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { api } from '@/lib/api';
import { activeUnits, refresh, useAction, useGet, useHome } from '@/lib/data';
import { firstName, useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { PassPage } from '@/lib/types';
import { ltr } from '@/lib/words';
import { ask } from '@/ui/ask';
import { Avatar, Button, Detail, ErrorNote, Group } from '@/ui/basics';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { offerPush } from '@/features/offer-push';
import { PassTag } from '@/features/pass';

export default function PassScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pass = useGet<PassPage>(`/v1/passes/${id}`);
  return <Load of={pass}>{(p) => <Pass p={p} />}</Load>;
}

function Pass({ p }: { p: PassPage }) {
  const t = useT();
  const { me, timezone } = useHome();
  const f = useFormat(timezone);
  const { busy, error, run } = useAction();
  const home = activeUnits(me).find((u) => u.unit_id === p.unit_id);
  const active = p.status === 'active';
  const today = p.visit_date <= f.today;
  const guest = firstName(p.guest_name);

  const share = () => void Share.share({ message: t.shareText(guest, f.day(p.visit_date), p.share_url) }).then(() => offerPush(t, guest)).catch(() => {});
  async function cancel() {
    if (!(await ask({ title: t.cancelPassAsk, body: t.cancelPassBody(guest), yes: t.cancelPass, no: t.keepIt, danger: true }))) return;
    if (await run(() => api.post(`/v1/passes/${p.id}/cancel`))) await refresh('/v1/passes');
  }
  const again = () => router.push({ pathname: '/passes/new', params: { name: p.guest_name, mobile: p.guest_mobile ?? '' } });
  return (
    <Screen
      onRefresh={() => refresh(`/v1/passes/${p.id}`)}
      footer={<>
        <ErrorNote>{error}</ErrorNote>
        {active && <Button testID="share-pass" icon="share" label={t.sharePass} onPress={share} />}
        {active && <Button testID="cancel-pass" kind="dangerText" label={t.cancelPass} onPress={() => void cancel()} busy={busy} />}
        {!active && home?.can_create_passes && <Button testID="invite-again" label={p.status === 'entered' ? t.inviteAgain : t.newPassAgain} onPress={again} />}
      </>}>
      <View style={styles.who}>
        <Avatar name={p.guest_name} size={56} />
        <View style={{ flex: 1, gap: 6, alignItems: 'flex-start' }}>
          <Text kind="title">{p.guest_name}</Text>
          <PassTag pass={p} today={f.today} />
        </View>
      </View>
      {active ? (
        <View style={{ alignItems: 'center', gap: 12 }}>
          <View accessible accessibilityRole="image" accessibilityLabel={t.passCode} style={[styles.qr, !today && { opacity: 0.55 }]}>
            <QRCode value={p.share_code} size={184} backgroundColor="#FFFFFF" color="#1C1B1A" />
          </View>
          <Text kind="sub" center style={{ maxWidth: 320 }}>{today ? t.passToday(guest) : t.passLater(f.fromDay(p.visit_date))}</Text>
        </View>
      ) : p.status !== 'entered' && <Text color="text2">{f.pick(p, 'reason') || (p.status === 'missed' ? t.passMissed : t.passCancelled)}</Text>}
      <Group>
        <Detail label={t.date} value={f.day(p.visit_date)} />
        {p.entered_at && <Detail label={t.enteredAt} value={f.moment(p.entered_at)} />}
        {p.gate && <Detail label={t.gate} value={p.gate} />}
        {home && <Detail label={t.apartment} value={ltr(home.number)} />}
        {p.guest_mobile && <Detail label={t.mobile} value={f.mobile(p.guest_mobile)} />}
        <Detail label={t.passNo} value={ltr(`#${p.pass_no}`)} />
      </Group>
    </Screen>
  );
}
const styles = StyleSheet.create({
  who: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  qr: { width: 220, height: 220, borderRadius: 24, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
});
