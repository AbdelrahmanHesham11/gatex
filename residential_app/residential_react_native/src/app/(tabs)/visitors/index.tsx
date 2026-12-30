import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { refresh, useHome, usePages } from '@/lib/data';
import { daysBetween, useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { Pass } from '@/lib/types';
import { Avatar, Empty, Group, Note, Row } from '@/ui/basics';
import { Fab } from '@/ui/fab';
import { Segments } from '@/ui/form';
import { BarAdd } from '@/ui/header';
import { Load, Screen } from '@/ui/screen';
import { PassTag } from '@/features/pass';

export default function Visitors() {
  const t = useT();
  const { home, id, timezone } = useHome();
  const f = useFormat(timezone);
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const passes = usePages<Pass>(`/v1/passes?unit_id=${id}`, 'passes');
  const all = passes.items ?? [];

  // A pass is made at most 30 days ahead. So after 31 days there can't be another active one.
  const last = all.at(-1);
  const mayHide = !!last && daysBetween(last.created_at, f.today) <= 31;
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = passes;
  useEffect(() => {
    if (tab === 'active' && mayHide && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [tab, mayHide, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const active = all.filter((p) => p.status === 'active').sort((a, b) => a.visit_date.localeCompare(b.visit_date) || b.id - a.id);
  const today = active.filter((p) => p.visit_date <= f.today);
  const later = active.filter((p) => p.visit_date > f.today);
  const past = all.filter((p) => p.status !== 'active').sort((a, b) => b.visit_date.localeCompare(a.visit_date) || b.id - a.id);
  const recent = past.filter((p) => daysBetween(p.visit_date, f.today) < 7);
  const older = past.filter((p) => daysBetween(p.visit_date, f.today) >= 7);
  const create = () => router.push('/passes/new');

  const row = (p: Pass) => (
    <Row
      key={p.id} testID={`pass-${p.id}`} before={<Avatar name={p.guest_name} size={42} />} title={p.guest_name} sub={f.day(p.visit_date)}
      after={<PassTag pass={p} today={f.today} />} onPress={() => router.push(`/passes/${p.id}`)}
    />
  );
  if (home && !home.can_create_passes) return <Screen tab onRefresh={() => refresh('/v1/me')}><Note tone="grey" icon="lock">{t.passesNotAllowed}</Note></Screen>;
  return (
    <>
      <Screen tab onRefresh={() => refresh('/v1/passes')} onEnd={tab === 'history' ? passes.more : undefined}>
        {home?.can_create_passes && <BarAdd label={t.newPass} onPress={create} />}
        <Segments testID="visitors-tab" value={tab} onChange={setTab} options={[{ id: 'active', label: t.active, count: active.length }, { id: 'history', label: t.history }]} />
        <Load of={{ ...passes, data: passes.items }}>
          {() => (tab === 'active'
            ? <>
                {!active.length && <Empty icon="ticket" title={t.noPasses} body={t.noPassesBody} action={home?.can_create_passes ? { label: t.newPass, onPress: create } : undefined} />}
                <Group title={t.today}>{today.map(row)}</Group>
                <Group title={t.upcoming}>{later.map(row)}</Group>
              </>
            : <>
                {!past.length && <Empty icon="clock" title={t.noVisits} body={t.noVisitsBody} />}
                <Group title={t.thisWeek}>{recent.map(row)}</Group>
                <Group title={t.earlier}>{older.map(row)}</Group>
              </>)}
        </Load>
      </Screen>
      {home?.can_create_passes && <Fab tab testID="new-pass" label={t.newPass} onPress={create} />}
    </>
  );
}
