import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api } from '../lib/api';
import { pageName } from '../lib/labels';
import { useLook, type Lang, type Theme } from '../lib/language';
import { MeContext } from '../lib/me';
import { useAction, useSession } from '../lib/query';
import type { Page } from '../lib/types';
import { Icon, type IconName } from '../ui/icon';
import { Avatar, Button, Loaded } from '../ui/kit';

const MENU: { page: Page; to: string; icon: IconName }[] = [
  { page: 'analytics', to: 'analytics', icon: 'chart' }, { page: 'access_requests', to: 'apartments', icon: 'door' }, { page: 'profile_changes', to: 'profiles', icon: 'person' }, { page: 'household', to: 'household', icon: 'people' },
  { page: 'units', to: 'units', icon: 'building' }, { page: 'fees', to: 'fees', icon: 'money' }, { page: 'maintenance', to: 'maintenance', icon: 'tool' }, { page: 'facilities', to: 'facilities', icon: 'pool' },
  { page: 'gate_entries', to: 'entries', icon: 'gate' }, { page: 'guest_passes', to: 'passes', icon: 'ticket' }, { page: 'news', to: 'news', icon: 'news' },
  { page: 'settings', to: 'settings', icon: 'gear' }, { page: 'team', to: 'team', icon: 'shield' }, { page: 'activity_log', to: 'activity', icon: 'list' },
];

export function Shell() {
  const { t, lang, theme, setLang, setTheme } = useLook();
  const session = useSession(), all = useQueryClient(), go = useNavigate(), { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const settings = session.data?.me;
  useEffect(() => { if (settings) { setLang(settings.language); setTheme(settings.theme); } }, [settings?.id]); // their own choice, on any computer
  const save = useAction((v: { language?: Lang; theme?: Theme }) => api('PATCH', '/me', v));
  const leave = useAction(() => api('POST', '/auth/sign-out'), undefined, () => { all.clear(); go('/dashboard/sign-in', { replace: true }); });

  if (session.data === null) return <Navigate to="/dashboard/sign-in" replace />;
  return <Loaded query={session}>{(me) => me && (
    <MeContext value={me}>
      <div className="shell">
        <div className="topbar"><Button look="plain" icon="menu" aria-label={t('Menu', 'القائمة')} aria-expanded={open} onClick={() => setOpen(true)} /><strong className="cut grow">{me.compound.name}</strong><Link className="btn plain icon" to="notifications" aria-label={t(`Notifications, ${me.unread} new`, `الإشعارات، ${me.unread} جديد`)}><Icon name="bell" />{!!me.unread && <span className="dot" />}</Link></div>
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
        <nav className={`side ${open ? 'open' : ''}`} aria-label={t('Menu', 'القائمة')} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
          <div className="brand"><h2 className="cut">{me.compound.name}</h2><p className="muted small">{t('Powered by GateX', 'مدعوم من GateX')}</p></div>
          <NavLink end className="nav" to="/dashboard"><Icon name="home" />{t('Overview', 'نظرة عامة')}</NavLink>
          <NavLink className="nav" to="notifications"><Icon name="bell" />{t('Notifications', 'الإشعارات')}{!!me.unread && <span className="count">{me.unread >= 100 ? '99+' : me.unread}</span>}</NavLink>
          {MENU.filter((m) => me.can[m.page]).map((m) => (
            <NavLink key={m.page} className="nav" to={m.to}><Icon name={m.icon} />{pageName(m.page, t)}{!!me.waiting[m.page] && <span className="count">{me.waiting[m.page]}</span>}</NavLink>))}
          <div style={{ marginTop: 'auto', paddingTop: 16 }}>
            <button type="button" className="nav" onClick={() => { const next = lang === 'ar' ? 'en' : 'ar'; setLang(next); save.mutate({ language: next }); }}><Icon name="globe" />{t('العربية', 'English')}</button>
            <button type="button" className="nav" onClick={() => { const next = ({ system: 'dark', dark: 'light', light: 'system' } as const)[theme]; setTheme(next); save.mutate({ theme: next }); }}>
              <Icon name="moon" />{{ system: t('Look: automatic', 'المظهر: تلقائي'), dark: t('Look: dark', 'المظهر: داكن'), light: t('Look: light', 'المظهر: فاتح') }[theme]}</button>
            <button type="button" className="nav" disabled={leave.isPending} onClick={() => leave.mutate()}><Icon name="out" />{t('Sign out', 'تسجيل الخروج')}</button>
            <div className="row" style={{ padding: '12px 8px 4px' }}><Avatar name={me.me.full_name} /><div className="grow"><div className="strong cut">{me.me.full_name}</div><div className="muted small cut"><bdi>{me.me.email}</bdi></div></div></div>
          </div>
        </nav>
        <main className="main"><Outlet /></main>
      </div>
    </MeContext>)}</Loaded>;
}

export function Crashed() {
  const { t } = useLook();
  return <main className="door"><div><h1>{t('Something went wrong', 'حدث خطأ')}</h1><Button look="primary" onClick={() => window.location.reload()}>{t('Open the page again', 'إعادة فتح الصفحة')}</Button></div></main>;
}
