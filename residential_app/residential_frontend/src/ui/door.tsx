import { useEffect, type ReactNode } from 'react';
import { useLook } from '../lib/language';
import { Button } from './kit';

/** A page without the menu: signing in, and the pages for guests. */
export function Door({ title, about, look = '', children }: { title: string; about?: string; look?: '' | 'guest' | 'guest long'; children: ReactNode }) {
  const { t, lang, setLang } = useLook();
  useEffect(() => { document.title = `${title} · GateX`; }, [title]);
  return (
    <main className={`door ${look}`}><div>
      <div className="row between"><strong>GateX</strong><Button look="plain" icon="globe" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{t('العربية', 'English')}</Button></div>
      <div className="stack tight"><h1>{title}</h1>{about && <p className="muted">{about}</p>}</div>
      {children}
    </div></main>
  );
}
