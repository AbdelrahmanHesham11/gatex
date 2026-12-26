import { useQueries } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { api } from '@/lib/api';
import { activeUnits, refresh, useAction, useMe } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { MyUnit, Transfer } from '@/lib/types';
import { ltr } from '@/lib/words';
import { ask } from '@/ui/ask';
import { Button, Detail, Empty, ErrorNote, Group, Note, Tag } from '@/ui/basics';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { RequestTag } from '@/features/request-tag';

export default function TransferScreen() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: me } = useMe();
  const owned = activeUnits(me).filter((u) => u.role === 'owner');
  const lists = useQueries({
    queries: owned.map((u) => ({ queryKey: [`/v1/transfers?unit_id=${u.unit_id}`], queryFn: () => api.get<{ transfers: Transfer[] }>(`/v1/transfers?unit_id=${u.unit_id}`) })),
  });
  const found = lists.flatMap((l, i) => l.data?.transfers.filter((x) => x.id === Number(id)).map((transfer) => ({ transfer, home: owned[i] })) ?? [])[0];
  const data = found ?? (lists.every((l) => l.data) ? null : undefined);
  return <Load of={{ data, error: lists.find((l) => l.error)?.error ?? null, refetch: () => refresh('/v1/transfers') }}>{(x) => (x ? <Sale x={x.transfer} home={x.home} /> : <Empty icon="home" title={t.errors.not_found} />)}</Load>;
}

function Sale({ x, home }: { x: Transfer; home: MyUnit }) {
  const t = useT();
  const f = useFormat();
  const { busy, error, run } = useAction();
  const mine = x.owners.find((o) => o.me);
  const open = x.status === 'waiting';
  const reason = f.pick(x, 'reason');
  async function answer(accepted: boolean) {
    if (!(await ask({ title: accepted ? t.acceptAsk : t.refuseAsk, body: accepted ? t.acceptBody : t.refuseBody, yes: accepted ? t.accept : t.refuse, no: t.cancel, danger: true }))) return;
    await run(() => api.post(`/v1/transfers/${x.id}/answer`, { accepted }));
    await refresh('/v1/transfers');
  }
  async function cancel() {
    if (!(await ask({ title: t.cancelRequestAsk, body: t.cancelRequestBody, yes: t.cancelSale, no: t.keepIt, danger: true }))) return;
    await run(() => api.post(`/v1/transfers/${x.id}/cancel`));
    await refresh('/v1/transfers');
  }
  return (
    <Screen
      onRefresh={() => refresh('/v1/transfers')}
      footer={open && (x.mine || (mine && mine.accepted === null)) ? <>
        <ErrorNote>{error}</ErrorNote>
        {mine?.accepted === null && <Button testID="accept" label={t.accept} onPress={() => void answer(true)} busy={busy} />}
        {mine?.accepted === null && <Button testID="refuse" kind="dangerText" label={t.refuse} onPress={() => void answer(false)} disabled={busy} />}
        {x.mine && mine?.accepted !== null && <Button kind="dangerText" label={t.cancelSale} onPress={() => void cancel()} busy={busy} />}
      </> : undefined}>
      <Text color="text2">{t.transferBody}</Text>
      {!!reason && <Note tone="red" icon="error" title={t.fromManagement}>{reason}</Note>}
      <Group>
        <Detail label={t.apartment} value={ltr(home.number)} />
        <Detail label={t.transferTo} value={x.buyer_name} />
        <Detail label={t.date} value={f.moment(x.created_at)} />
        <Detail label={t.managementReview} after={<RequestTag status={x.status} />} />
      </Group>
      <Group title={t.owners}>
        {x.owners.map((o, i) => <Detail key={i} label={o.name} after={<Tag tone={o.accepted ? 'green' : o.accepted === false ? 'red' : 'grey'}>{o.accepted ? t.accepted : o.accepted === false ? t.refused : t.notAnswered}</Tag>} />)}
      </Group>
    </Screen>
  );
}
