import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { queries, refresh, switchHome, useAction, useGet } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import type { AccessRequestPage, Me } from '@/lib/types';
import { ltr } from '@/lib/words';
import { ask } from '@/ui/ask';
import { Button, Card, ErrorNote, Group, Note } from '@/ui/basics';
import { SwitchRow } from '@/ui/form';
import { Icon } from '@/ui/icon';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { DocumentRow } from '@/features/document-row';

export default function AccessRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/v1/access-requests/${id}`;
  const request = useGet<AccessRequestPage>(path);
  return <Screen onRefresh={() => refresh('/v1/access-requests', '/v1/me')}><Load of={request}>{(r) => <Status r={r} path={path} />}</Load></Screen>;
}

function Status({ r, path }: { r: AccessRequestPage; path: string }) {
  const t = useT();
  const f = useFormat();
  const { busy, error, run } = useAction();
  const open = r.status === 'waiting' || r.status === 'document_needed';
  const [title, body] = {
    waiting: [t.checkingTitle, t.checkingBody], document_needed: [t.moreTitle, t.moreBody], rejected: [t.rejectedTitle(r.unit_number), t.rejectedBody],
    approved: [t.approvedTitle, t.approvedBody(r.unit_number)], cancelled: [t.cancelledTitle, t.cancelledBody],
  }[r.status];
  const said = r.note || f.pick(r, 'reason');

  async function cancel() {
    if (!(await ask({ title: t.cancelRequestAsk, body: t.cancelRequestBody, yes: t.cancelRequest, no: t.keepIt, danger: true }))) return;
    if (await run(() => api.post(`${path}/cancel`))) await refresh('/v1/access-requests');
  }
  async function notify(on: boolean) {
    queries.setQueryData<AccessRequestPage>([path], (x) => x && { ...x, notify_on_approval: on });
    if (!(await run(() => api.patch(path, { notify_on_approval: on })))) void refresh(path);
  }
  async function enter() {
    await refresh('/v1/me');
    const home = queries.getQueryData<Me>(['/v1/me'])?.units.find((u) => u.compound_id === r.compound_id && u.number.toLowerCase() === r.unit_number.toLowerCase());
    if (home) await switchHome(home.unit_id).catch(() => {});
    router.dismissTo('/');
  }
  return (
    <>
      <Text kind="title">{title}</Text>
      <Text color="text2">{body}</Text>
      {(r.status === 'document_needed' || r.status === 'rejected') && !!said && <Note tone={r.status === 'rejected' ? 'red' : 'amber'} icon="error" title={t.fromManagement}>{said}</Note>}
      {r.needed_document && r.status === 'document_needed' && (
        <Group>
          <DocumentRow title={t[r.needed_document]} onUploaded={(file_id) => void run(() => api.post(`${path}/documents`, { file_id, kind: r.needed_document })).then(() => refresh('/v1/access-requests'))} />
        </Group>
      )}
      {open && (
        <Card style={{ gap: 14 }}>
          <Step done title={t.numberVerified} />
          <Step done title={t.detailsSent} sub={f.list(ltr(r.unit_number), t[r.role], f.moment(r.created_at))} />
          <Step title={t.managementReview} sub={r.status === 'waiting' ? t.statusWaiting : t.statusNeeded} />
        </Card>
      )}
      {open && <Group><SwitchRow label={t.notifyApproved} value={r.notify_on_approval} onChange={(on) => void notify(on)} /></Group>}
      <ErrorNote>{error}</ErrorNote>
      {r.status === 'approved' && <Button label={t.goHome} onPress={() => void enter()} testID="enter" />}
      {(r.status === 'rejected' || r.status === 'cancelled') && <Button label={t.sendCorrected} onPress={() => router.replace('/access-requests/new')} />}
      {open && <Button kind="dangerText" label={t.cancelRequest} onPress={() => void cancel()} busy={busy} />}
    </>
  );
}

function Step({ done, title, sub }: { done?: boolean; title: string; sub?: string }) {
  const c = useTheme();
  return (
    <View accessible style={styles.step}>
      <View style={[styles.dot, done ? { backgroundColor: c.green, borderColor: c.green } : { borderColor: c.accent, borderWidth: 6 }]}>{done && <Icon name="check" size={13} color={c.card} bold />}</View>
      <View style={{ flex: 1 }}><Text kind="strong">{title}</Text>{!!sub && <Text kind="sub">{sub}</Text>}</View>
    </View>
  );
}
const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 12 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
