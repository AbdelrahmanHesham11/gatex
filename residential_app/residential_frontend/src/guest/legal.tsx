import type { ReactNode } from 'react';
import { useLook } from '../lib/language';
import { Door } from '../ui/door';
import privacyAr from './legal/privacy.ar.md?raw';
import privacyEn from './legal/privacy.en.md?raw';
import termsAr from './legal/terms.ar.md?raw';
import termsEn from './legal/terms.en.md?raw';

/** `# ` is a heading, `- ` a list item, an empty line starts a new paragraph. */
const blocks = (text: string): ReactNode[] => text.replace(/\r/g, '').replace(/^#+ .*$/gm, '\n$&\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).map((b, i) => {
  if (/^#+ /.test(b)) return <h2 key={i}>{b.replace(/^#+ /, '')}</h2>;
  if (b.split('\n').every((l) => l.startsWith('- '))) return <ul key={i}>{b.split('\n').map((l) => <li key={l}>{l.slice(2)}</li>)}</ul>;
  return <p key={i} className="text">{b}</p>;
});

function Legal({ title, text }: { title: string; text: string }) {
  const { t } = useLook();
  return <Door look="guest long" title={title}>{text.trim() ? blocks(text) : <p className="note">{t('This text is not published yet.', 'لم يُنشر هذا النص بعد.')}</p>}</Door>;
}
export function Terms() {
  const { t } = useLook();
  return <Legal title={t('Terms', 'الشروط')} text={t(termsEn, termsAr)} />;
}
export function Privacy() {
  const { t } = useLook();
  return <Legal title={t('Privacy Policy', 'سياسة الخصوصية')} text={t(privacyEn, privacyAr)} />;
}
