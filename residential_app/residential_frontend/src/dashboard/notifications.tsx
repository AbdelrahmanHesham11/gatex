import { useNavigate } from 'react-router';
import { useAddress } from '../lib/address';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { alertName } from '../lib/labels';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { useAction, usePages } from '../lib/query';
import type { Alert, Notice, Page } from '../lib/types';
import { Button, Check, Empty, Failure, Header, Loaded, Tabs } from '../ui/kit';

/** An alert is only offered to somebody who may open one of its pages; the others never get it. */
const ALERTS: [Alert, Page[]][] = [['new_request', ['access_requests', 'profile_changes', 'household', 'maintenance']], ['late_review', ['access_requests', 'profile_changes', 'household']], ['no_technician', ['maintenance']], ['neighbour_post', ['news']], ['gate_problem', ['gate_entries']], ['rental_ending', ['units']], ['login_change', ['profile_changes']]];

export function Notifications() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), a = useAddress(), go = useNavigate(), tab = a.pick('tab', ['list', 'settings']);
  const query = usePages<{ off: Alert[]; notifications: Notice[] }, Notice>('/notifications', (p) => p.notifications, (last) => `?before=${last.id}`, 30);
  const mark = useAction((v: { read: number } | { read_up_to: number }) => api('PATCH', '/notifications', v)), turn = useAction((v: { alert: Alert; on: boolean }) => api('PATCH', '/notifications', v), t('Saved', 'تم الحفظ'));
  return (
    <>
      <Header title={t('Notifications', 'الإشعارات')} about={t('Only you see these', 'لا يراها غيرك')}>{!!me.unread && query.data?.pages[0].notifications[0] && <Button icon="check" busy={mark.isPending} onClick={() => mark.mutate({ read_up_to: query.data.pages[0].notifications[0].id })}>{t('Mark all as read', 'تعليم الكل كمقروء')}</Button>}</Header>
      <Tabs value={tab} onChange={(v) => a.set({ tab: v === 'list' ? null : v })} options={[{ value: 'list', label: t('New and earlier', 'الجديدة والسابقة'), count: me.unread }, { value: 'settings', label: t('What I hear about', 'ما أُبلَّغ به') }]} />
      <Loaded query={query}>{({ pages }) => tab === 'settings' ? (
        <section className="card pad">
          {ALERTS.filter(([, needs]) => needs.some((p) => me.can[p])).map(([alert]) => { const [name, about] = alertName(alert, t); return (
            <div key={alert} className="line"><Check checked={turn.isPending && turn.variables.alert === alert ? turn.variables.on : !pages[0].off.includes(alert)} disabled={turn.isPending} onChange={(on) => turn.mutate({ alert, on })} label={<><span className="strong">{name}</span><br /><span className="muted small">{about}</span></>} /></div>); })}
          <Failure error={turn.error} />
        </section>) : (
        <div className="card">
          {!pages[0].notifications.length && <Empty icon="bell">{t('No notifications yet', 'لا توجد إشعارات بعد')}</Empty>}
          {pages.flatMap((p) => p.notifications).map((n) => (
            <button key={n.id} type="button" className={`item ${n.read_at ? '' : 'new'}`} onClick={() => { if (!n.read_at) mark.mutate({ read: n.id }); if (n.link?.startsWith('/')) go(`/dashboard${n.link}`); }}>
              <span className="grow"><span className={n.read_at ? '' : 'strong'}><bdi>{n.title}</bdi></span><span className="muted small">{alertName(n.alert, t)[0]} · {f.ago(n.created_at)}</span></span>{!n.read_at && <span className="dot" role="img" aria-label={t('New', 'جديد')} />}</button>))}
          {query.hasNextPage && <div className="empty"><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show earlier', 'عرض الأقدم')}</Button></div>}
        </div>)}</Loaded>
    </>
  );
}
