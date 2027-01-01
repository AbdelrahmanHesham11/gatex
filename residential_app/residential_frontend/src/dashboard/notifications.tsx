import { Link, useNavigate } from 'react-router';
import { useAddress } from '../lib/address';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { alertName } from '../lib/labels';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { useAction, useGet, usePages } from '../lib/query';
import type { Alert, Notice, Page } from '../lib/types';
import { Icon, type IconName } from '../ui/icon';
import { Button, Failure, Header, Loaded, Switch, Tabs } from '../ui/kit';
import { Nothing } from './queue';

/** An alert is only offered to somebody who may open one of its pages; the others never get it. */
const ALERTS: [Alert, Page[], IconName][] = [['new_request', ['access_requests', 'profile_changes', 'household', 'maintenance'], 'people'], ['late_review', ['access_requests', 'profile_changes', 'household'], 'alert'], ['no_technician', ['maintenance'], 'tool'], ['neighbour_post', ['news'], 'news'], ['gate_problem', ['gate_entries'], 'gate'], ['rental_ending', ['units'], 'key'], ['login_change', ['profile_changes'], 'person']];
interface List { off: Alert[]; notifications: Notice[] }

export function Notifications() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), a = useAddress(), go = useNavigate(), tab = a.pick('tab', ['all', 'new']);
  const query = usePages<List, Notice>('/notifications', (p) => p.notifications, (last) => `?before=${last.id}`, 30);
  const mark = useAction((v: { read: number } | { read_up_to: number }) => api('PATCH', '/notifications', v)), newest = query.data?.pages[0].notifications[0];
  const today = f.date(new Date().toISOString());
  const row = (n: Notice) => { const hot = n.alert === 'late_review' || n.alert === 'gate_problem'; return (
    <button key={n.id} type="button" className="notice" onClick={() => { if (!n.read_at) mark.mutate({ read: n.id }); if (n.link?.startsWith('/')) go(`/dashboard${n.link}`); }}>
      <span className={`notice-icon ${hot ? 'hot' : ''}`} aria-hidden><Icon name={ALERTS.find(([x]) => x === n.alert)?.[2] ?? 'bell'} size={20} /></span>
      <span className="grow two-line"><span className={n.read_at ? '' : 'strong'}><bdi>{n.title}</bdi></span><span>{alertName(n.alert, t)[0]}</span></span>
      <span className="muted small">{f.date(n.created_at) === today ? f.clock(n.created_at) : f.date(n.created_at)}</span>{!n.read_at && <span className="dot" role="img" aria-label={t('New', 'جديد')} />}</button>); };
  return (
    <>
      <Header title={t('Notifications', 'الإشعارات')} about={t('Click one to open it. Only you see these.', 'اضغط على إشعار لفتحه. لا يراها غيرك.')}><Link className="btn" to="/dashboard/profile"><Icon name="gear" size={17} />{t('Choose notifications', 'اختيار الإشعارات')}</Link>
        {!!me.unread && newest && <Button icon="check" busy={mark.isPending} onClick={() => mark.mutate({ read_up_to: newest.id })}>{t('Mark all as read', 'تعليم الكل كمقروء')}</Button>}</Header>
      <Tabs value={tab} onChange={(v) => a.set({ tab: v === 'all' ? null : v })} options={[{ value: 'all', label: t('All', 'الكل') }, { value: 'new', label: t('New', 'الجديدة'), count: me.unread }]} />
      <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.notifications).filter((n) => tab === 'all' || !n.read_at) }}>{(all) => {
        const now = all.filter((n) => f.date(n.created_at) === today), old = all.filter((n) => !now.includes(n));
        return (
          <>
            {!all.length && <div className="card"><Nothing text={t("You're up to date", 'لا جديد لديك')} /></div>}
            {[[t('Today', 'اليوم'), now], [t('Earlier', 'سابقًا'), old]].map(([title, list]) => !!list.length && <section key={title as string} className="card" style={{ overflow: 'hidden' }}><h2 style={{ padding: '16px 20px 12px' }}>{title as string}</h2>{(list as Notice[]).map(row)}</section>)}
            {query.hasNextPage && <div className="row" style={{ justifyContent: 'center' }}><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show earlier', 'عرض الأقدم')}</Button></div>}
          </>);
      }}</Loaded>
    </>
  );
}

/** What I hear about. On my profile page. */
export function AlertSwitches() {
  const { t } = useLook();
  const me = useMe(), query = useGet<List>('/notifications'), turn = useAction((v: { alert: Alert; on: boolean }) => api('PATCH', '/notifications', v), t('Saved', 'تم الحفظ'));
  return <Loaded query={query}>{({ off }) => <div className="lines">{ALERTS.filter(([, needs]) => needs.some((p) => me.can[p])).map(([alert]) => { const [name, about] = alertName(alert, t);
    return <Switch key={alert} label={name} about={about} checked={turn.isPending && turn.variables.alert === alert ? turn.variables.on : !off.includes(alert)} disabled={turn.isPending} onChange={(on) => turn.mutate({ alert, on })} />; })}<Failure error={turn.error} /></div>}</Loaded>;
}
