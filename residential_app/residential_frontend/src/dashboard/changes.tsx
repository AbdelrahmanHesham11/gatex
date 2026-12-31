import { fileUrl } from '../lib/api';
import { relationName } from '../lib/labels';
import { useLook } from '../lib/language';
import type { Change } from '../lib/types';
import { Card } from '../ui/kit';

/** Before and after, side by side. */
export function Compare({ kind, before, after, oldPhoto, newPhoto }: { kind: Change; before: string | null; after: string | null; oldPhoto: number | null; newPhoto: number | null }) {
  const { t } = useLook();
  const show = (v: string | null, photo: number | null) => {
    if (kind === 'photo') return photo ? <a href={fileUrl(photo)} target="_blank" rel="noreferrer" aria-label={t('Open the photo', 'فتح الصورة')}><img src={fileUrl(photo)} alt="" /></a> : <span className="muted">{t('No photo', 'بدون صورة')}</span>;
    const text = kind === 'relationship' ? relationName(v, t) : v;
    return text ? <span className={`strong ${kind === 'mobile' || kind === 'email' ? 'ltr' : ''}`}>{text}</span> : <span className="muted">{t('Nothing', 'لا شيء')}</span>;
  };
  return <Card title={t('What changes', 'ما الذي يتغير')}><div className="compare"><div><span className="muted small">{t('Now', 'الحالي')}</span>{show(before, oldPhoto)}</div><div><span className="small copper-text">{t('New', 'الجديد')}</span>{show(after, newPhoto)}</div></div></Card>;
}
