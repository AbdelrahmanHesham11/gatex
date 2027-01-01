import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { pageName } from '../lib/labels';
import { useLook } from '../lib/language';
import { MeContext } from '../lib/me';
import { useSession } from '../lib/query';
import type { Me, Page } from '../lib/types';
import { Icon, type IconName } from '../ui/icon';
import { Avatar, Button, Loaded } from '../ui/kit';

/** The pages in the groups of the menu. Somebody sees only the ones they may open. */
const MENU: { page: Page; to: string; icon: IconName }[][] = [
  [{ page: 'access_requests', to: 'apartments', icon: 'door' }, { page: 'profile_changes', to: 'profiles', icon: 'person' }, { page: 'household', to: 'household', icon: 'people' }],
  [{ page: 'units', to: 'units', icon: 'building' }, { page: 'fees', to: 'fees', icon: 'money' }, { page: 'maintenance', to: 'maintenance', icon: 'tool' }, { page: 'facilities', to: 'facilities', icon: 'pool' },
    { page: 'gate_entries', to: 'entries', icon: 'gate' }, { page: 'guest_passes', to: 'passes', icon: 'ticket' }, { page: 'news', to: 'news', icon: 'news' }],
  [{ page: 'settings', to: 'settings', icon: 'gear' }, { page: 'team', to: 'team', icon: 'shield' }, { page: 'activity_log', to: 'activity', icon: 'list' }],
];

function Bell({ me }: { me: Me }) {
  const { t } = useLook();
  return <NavLink className="bell" to="notifications" aria-label={me.unread ? t(`Notifications, ${me.unread} new`, `الإشعارات، ${me.unread} جديد`) : t('Notifications', 'الإشعارات')}><Icon name="bell" />{!!me.unread && <b aria-hidden>{me.unread > 99 ? '99+' : me.unread}</b>}</NavLink>;
}

export function Shell() {
  const { t, lang, setLang, setTheme } = useLook();
  const session = useSession(), { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  const settings = session.data?.me;
  useEffect(() => { if (settings) { setLang(settings.language); setTheme(settings.theme); } }, [settings?.id]); // their own choice, on any computer

  if (session.data === null) return <Navigate to="/dashboard/sign-in" replace />;
  return <Loaded query={session}>{(me) => me && (
    <MeContext value={me}>
      <div className="shell">
        <div className="topbar"><Button look="plain" icon="menu" aria-label={t('Menu', 'القائمة')} aria-expanded={open} onClick={() => setOpen(true)} /><strong className="cut grow">{me.compound.name}</strong><Bell me={me} /></div>
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
        <nav className={`side ${open ? 'open' : ''}`} aria-label={t('Menu', 'القائمة')} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
          <div className="brand"><span className="logo" aria-hidden><Icon name="building" /></span><div className="grow"><div className="strong name">{me.compound.name}</div><div className="muted small cut">{t('Powered by GateX', 'مدعوم من GateX')}</div></div><Bell me={me} /></div>
          <NavLink end className="nav" to="/dashboard"><Icon name="home" />{t('Overview', 'نظرة عامة')}</NavLink>
          {me.can.analytics && <NavLink className="nav" to="analytics"><Icon name="chart" />{pageName('analytics', t)}</NavLink>}
          {MENU.map((group) => group.filter((m) => me.can[m.page])).filter((group) => group.length).map((group) => [
            <hr key={`line ${group[0].page}`} />,
            ...group.map((m) => <NavLink key={m.to} className="nav" to={m.to}><Icon name={m.icon} />{pageName(m.page, t)}{!!me.waiting[m.page] && <span className="count">{me.waiting[m.page]}</span>}</NavLink>),
          ])}
          <div className="account"><NavLink to="profile"><Avatar name={me.me.full_name} photo={me.me.photo_file_id} size="me" /><span className="grow two-line"><span className="strong cut">{me.me.full_name}</span><span className="cut">{me.me.job_title ?? (lang === 'ar' ? me.me.role_ar : me.me.role_en) ?? t('My profile', 'ملفي')}</span></span></NavLink></div>
        </nav>
        <main className="main"><Outlet /></main>
      </div>
    </MeContext>)}</Loaded>;
}

export function Crashed() {
  const { t } = useLook();
  return <main className="door"><div><h1>{t('Something went wrong', 'حدث خطأ')}</h1><Button look="primary" onClick={() => window.location.reload()}>{t('Open the page again', 'إعادة فتح الصفحة')}</Button><Link className="muted small" to="/dashboard">{t('Go to the overview', 'الذهاب إلى النظرة العامة')}</Link></div></main>;
}
