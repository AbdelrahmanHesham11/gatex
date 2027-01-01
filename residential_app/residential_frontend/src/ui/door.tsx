import { useEffect, type ReactNode } from 'react';
import { useLook } from '../lib/language';
import { Icon } from './icon';
import { Button } from './kit';

/** A page without the menu: signing in, and the pages for guests. */
export function Door({ title, about, look = '', children }: { title: string; about?: string; look?: '' | 'guest' | 'guest long'; children: ReactNode }) {
  const { t, lang, setLang } = useLook();
  useEffect(() => { document.title = `${title} · GateX`; }, [title]);
  return (
    <main className={`door ${look}`}><div>
      <div className="door-brand"><span className="logo" aria-hidden><Icon name="building" size={26} /></span><span className="two-line"><span className="strong">GateX</span>{!look && <span>{t('Management dashboard', 'لوحة الإدارة')}</span>}</span></div>
      <div className="card"><div className="stack tight"><h1>{title}</h1>{about && <p className="muted">{about}</p>}</div>{children}</div>
      <div className="door-foot"><span>{t('Powered by GateX', 'مدعوم من GateX')}</span><Button look="plain" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{t('العربية', 'English')}</Button></div>
    </div></main>
  );
}
