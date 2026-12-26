import { useState } from 'react';
import { download } from '../lib/api';
import { addDays } from '../lib/format';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { useAction } from '../lib/query';
import { Button, Dialog, Failure, Input } from '../ui/kit';

/** The days for a file that opens in Excel. */
export function Export({ path, name, start, most, onClose }: { path: string; name: string; start: string; most: number; onClose: () => void }) {
  const { t, lang } = useLook();
  const { today } = useMe().compound, [from, setFrom] = useState(start), [to, setTo] = useState(start > today ? start : today < addDays(start, most - 1) ? today : addDays(start, most - 1));
  const run = useAction(() => download(`${path}?from=${from}&to=${to}&lang=${lang}`, `${name}-${from}-${to}.csv`), t('Saved in your downloads', 'تم الحفظ في التنزيلات'), onClose);
  return (
    <Dialog title={t('Export for Excel', 'تصدير إلى Excel')} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
        <p className="muted">{t(`Up to ${most} days in one file. It holds names, so share it with care.`, `حتى ${most} يومًا في الملف الواحد. يحتوي على أسماء، فشاركه بحذر.`)}</p>
        <div className="two"><Input label={t('From', 'من')} type="date" required max={today} value={from} onChange={(e) => setFrom(e.target.value)} /><Input label={t('To', 'إلى')} type="date" required min={from} max={from && addDays(from, most - 1)} value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <Failure error={run.error} />
        <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="primary" icon="down" type="submit" busy={run.isPending}>{t('Export', 'تصدير')}</Button></div>
      </form>
    </Dialog>
  );
}
