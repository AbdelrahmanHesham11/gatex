import { router } from 'expo-router';
import { useState } from 'react';
import { refresh, useHome, usePages } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { Job } from '@/lib/types';
import { ltr } from '@/lib/words';
import { Empty, Group, Row } from '@/ui/basics';
import { Fab } from '@/ui/fab';
import { Segments } from '@/ui/form';
import { BarAdd } from '@/ui/header';
import { Load, Screen } from '@/ui/screen';
import { JobTag } from '@/features/job';

export default function Maintenance() {
  const t = useT();
  const { id, timezone } = useHome();
  const f = useFormat(timezone);
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const jobs = usePages<Job>(`/v1/maintenance?unit_id=${id}`, 'requests');
  const open = jobs.items?.filter((j) => j.status !== 'closed') ?? [];
  const closed = jobs.items?.filter((j) => j.status === 'closed') ?? [];
  const create = () => router.push('/maintenance/new');
  const row = (j: Job) => (
    <Row key={j.id} testID={`job-${j.id}`} icon={j.category} title={j.title || t[j.category]} sub={f.list(ltr(`#R-${j.request_no}`), f.moment(j.closed_at ?? j.created_at))} after={<JobTag status={j.status} />} onPress={() => router.push(`/maintenance/${j.id}`)} />
  );
  return (
    <>
      <Screen onRefresh={() => refresh('/v1/maintenance')} onEnd={jobs.more}>
        <BarAdd label={t.newRequest} onPress={create} />
        <Segments testID="jobs-tab" value={tab} onChange={setTab} options={[{ id: 'active', label: t.active, count: open.length }, { id: 'history', label: t.history }]} />
        <Load of={{ ...jobs, data: jobs.items }}>
          {() => (tab === 'active'
            ? open.length ? <Group>{open.map(row)}</Group> : <Empty icon="repair" title={t.noRequests} body={t.noRequestsBody} action={{ label: t.newRequest, onPress: create }} />
            : closed.length ? <Group>{closed.map(row)}</Group> : <Empty icon="clock" title={t.noOldRequests} body={t.noOldRequestsBody} />)}
        </Load>
      </Screen>
      <Fab testID="new-request" label={t.newRequest} onPress={create} />
    </>
  );
}
