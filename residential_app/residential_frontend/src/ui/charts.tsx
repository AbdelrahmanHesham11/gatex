import { createContext, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLook } from '../lib/language';
import { Button } from './kit';

const useNumber = () => { const { lang } = useLook(); return (n: number) => new Intl.NumberFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { maximumFractionDigits: 1 }).format(n); };

/** A chart in a card, with the same numbers as a table behind a button. */
/** The figures of the page as tables, for the file the export makes. */
export type Sheets = Map<string, { head: string[]; rows: (string | number)[][] }>;
export const SheetContext = createContext<Sheets | null>(null);
export function useSheet(title: string, head: string[], rows: (string | number)[][]) {
  const sheets = useContext(SheetContext);
  useEffect(() => { sheets?.set(title, { head, rows }); return () => { sheets?.delete(title); }; });
}

export function ChartCard({ title, about, head, rows, children }: { title: string; about?: ReactNode; head: string[]; rows: (string | number)[][]; children: ReactNode }) {
  const { t } = useLook();
  const number = useNumber(), [table, setTable] = useState(false);
  useSheet(title, head, rows);
  return (
    <section className="card pad stack">
      <div className="row between"><div><h2>{title}</h2>{about && <p className="muted small">{about}</p>}</div>{!!rows.length && <Button look="plain" aria-pressed={table} onClick={() => setTable(!table)}>{table ? t('Show the chart', 'عرض الرسم') : t('Show the numbers', 'عرض الأرقام')}</Button>}</div>
      {!rows.length ? <p className="muted">{t('Nothing in this period', 'لا يوجد شيء في هذه الفترة')}</p>
        : table ? <div className="scroll numbers"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, k) => <td key={k} className={typeof v === 'number' ? 'num' : ''}>{typeof v === 'number' ? number(v) : v}</td>)}</tr>)}</tbody></table></div>
          : children}
    </section>
  );
}

/** One number, and how it changed against the same number of days before. `better` says which way is good; without it no colour. */
export function Figure({ label, value, now, before, better, unit = 'percent', about }: { label: string; value: string; now?: number | null; before?: number | null; better?: 'up' | 'down'; unit?: 'percent' | 'points' | 'plain'; about?: string }) {
  const { t } = useLook();
  const number = useNumber();
  let note: ReactNode = about;
  if (now != null && before != null && !(unit === 'percent' && !before)) {
    const change = unit === 'percent' ? Math.round((now / before - 1) * 100) : Math.round((now - before) * 10) / 10;
    const size = unit === 'percent' ? `${number(Math.abs(change))}%` : unit === 'points' ? t(`${number(Math.abs(change))} points`, `${number(Math.abs(change))} نقطة`) : number(Math.abs(change));
    const good = better && change ? (change > 0) === (better === 'up') : null;
    note = <span className={good === null ? undefined : good ? 'good-text' : 'bad-text'}>{!change ? t('Same as before', 'كما كان') : change > 0 ? t(`${size} more than before`, `أكثر بـ ${size} من قبل`) : t(`${size} less than before`, `أقل بـ ${size} من قبل`)}</span>;
  }
  return <div className="card tile"><span className="muted">{label}</span><b>{value}</b><span className="muted small">{note ?? '\u00A0'}</span></div>;
}

/** `before` = what it is compared with: grey and dashed. Null = nothing yet, such as the hours that are still to come. */
export interface Series { name: string; values: (number | null)[]; before?: boolean }
const ink = (s: Series, i: number) => (s.before ? 'var(--faint)' : `var(--chart-${i + 1})`);
const Key = ({ s, i }: { s: Series; i: number }) => <i className="line-key" style={s.before ? { borderTop: `2px dashed ${ink(s, i)}`, height: 0 } : { background: ink(s, i) }} />;
const H = 220, TOP = 10, BOTTOM = 26, LEFT = 40, RIGHT = 12;
const steps = (max: number) => {
  const raw = Math.max(max, 4) / 4, power = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].find((s) => s * power >= raw)! * power);
  return Array.from({ length: Math.ceil(Math.max(max, 1) / step) + 1 }, (_, i) => i * step);
};

/** One or two lines over time. Point at it, or use the arrow keys, to read a day. */
export function Lines({ labels, series, title }: { labels: string[]; series: Series[]; title: string }) {
  const box = useRef<HTMLDivElement>(null), number = useNumber();
  const [width, setWidth] = useState(600), [at, setAt] = useState<number | null>(null);
  useEffect(() => { const watch = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width))); watch.observe(box.current!); return () => watch.disconnect(); }, []);
  const ticks = steps(Math.max(...series.flatMap((s) => s.values.map((v) => v ?? 0)))), top = ticks.at(-1)!, last = labels.length - 1;
  const x = (i: number) => (last ? LEFT + (i / last) * (width - LEFT - RIGHT) : (LEFT + width - RIGHT) / 2), y = (v: number) => TOP + (1 - v / top) * (H - TOP - BOTTOM);
  const every = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor((width - LEFT) / 80))));
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) { e.preventDefault(); setAt(Math.min(last, Math.max(0, (at ?? (step > 0 ? -1 : last + 1)) + step))); }
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      {series.length > 1 && <div className="legend">{series.map((s, i) => <span key={s.name}><Key s={s} i={i} />{s.name}</span>)}</div>}
      <div ref={box} className="plot" dir="ltr" onPointerLeave={() => setAt(null)}
        onPointerMove={(e) => { const px = e.clientX - e.currentTarget.getBoundingClientRect().left; setAt(Math.min(last, Math.max(0, last ? Math.round(((px - LEFT) / (width - LEFT - RIGHT)) * last) : 0))); }}>
        <svg width={width} height={H} role="img" aria-label={title} tabIndex={0} onKeyDown={keys} onBlur={() => setAt(null)}>
          {ticks.map((v) => <g key={v}><line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{number(v)}</text></g>)}
          {labels.map((l, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 && last ? 'start' : i === last ? 'end' : 'middle'}>{l}</text>)}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} stroke="var(--edge-strong)" />}
          {series.map((s, i) => {
            const known = s.values.flatMap((v, k) => (v === null ? [] : [[x(k), y(v)] as const])), path = known.map(([a, b], k) => `${k ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('');
            const here = s.values[at ?? 0];
            return <g key={s.name}>{!i && known.length > 1 && series.filter((o) => !o.before).length === 1 && <path d={`${path}L${known.at(-1)![0]} ${y(0)}L${known[0][0]} ${y(0)}Z`} fill={ink(s, i)} opacity={0.1} />}
              <path d={path} fill="none" stroke={ink(s, i)} strokeWidth={2} strokeDasharray={s.before ? '5 5' : undefined} strokeLinejoin="round" strokeLinecap="round" />
              {(at !== null || !last) && here !== null && <circle cx={x(at ?? 0)} cy={y(here)} r={4.5} fill={ink(s, i)} stroke="var(--card)" strokeWidth={2} />}</g>;
          })}
        </svg>
        {at !== null && <div className="tip" style={x(at) > width / 2 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}><span className="muted small" dir="auto">{labels[at]}</span>
          {series.map((s, i) => { const v = s.values[at]; return v !== null && <span key={s.name} className="row" style={{ gap: 6 }}><Key s={s} i={i} /><strong className="num">{number(v)}</strong><span className="muted">{s.name}</span></span>; })}</div>}
      </div>
    </div>
  );
}

/** Amounts under each other. Every bar has its number, so nothing is hidden behind pointing at it. `share` adds the part of the whole. */
export function Bars({ items, share }: { items: { name: string; n: number }[]; share?: boolean }) {
  const number = useNumber(), most = Math.max(1, ...items.map((i) => i.n)), all = items.reduce((n, i) => n + i.n, 0);
  return <ul className="bars">{items.map((i) => <li key={i.name}><span className="cut"><bdi>{i.name}</bdi></span><span className="num"><strong>{number(i.n)}</strong>{share && !!all && <span className="muted"> {Math.round((i.n / all) * 100)}%</span>}</span><span className="bar"><i style={{ width: `${(i.n / most) * 100}%`, minWidth: i.n ? 3 : 0 }} /></span></li>)}</ul>;
}

/** The last days in a corner of a number. Its number is written beside it. */
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const top = Math.max(...values), low = Math.min(...values), W = 84, H = 30;
  const at = values.map((v, i) => [2 + (i / (values.length - 1)) * (W - 6), 3 + (1 - (v - low) / (top - low || 1)) * (H - 6)]);
  return <svg className="spark" width={W} height={H} aria-hidden><polyline points={at.map((p) => p.join()).join(' ')} fill="none" stroke="var(--copper-edge)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /><circle cx={at.at(-1)![0]} cy={at.at(-1)![1]} r={3} fill="var(--copper)" /></svg>;
}

/** Which hours of the week are busy. Darker = more. */
export function Heat({ cells, days, hourName, of }: { cells: { dow: number; hour: number; n: number }[]; days: string[]; hourName: (h: number) => string; of: (n: string, day: string, hour: string) => string }) {
  const { t } = useLook();
  const number = useNumber(), [at, setAt] = useState('');
  const first = Math.min(...cells.map((c) => c.hour)), last = Math.max(...cells.map((c) => c.hour)), most = Math.max(...cells.map((c) => c.n));
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i), value = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c.n]));
  const shade = (n: number) => (n ? `color-mix(in srgb, var(--chart-1) ${Math.round(14 + (n / most) * 86)}%, var(--card))` : 'var(--inner)');
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="scroll"><div className="heat" style={{ gridTemplateColumns: `max-content repeat(${hours.length}, minmax(24px, 1fr))` }}>
        <span />{hours.map((h) => <span key={h} className="muted small heat-hour">{h % 3 === 0 || hours.length < 7 ? hourName(h) : ''}</span>)}
        {days.map((d, dow) => [<span key={d} className="muted small">{d}</span>, ...hours.map((h) => {
          const n = value.get(`${dow}-${h}`) ?? 0, text = of(number(n), d, hourName(h));
          return <i key={`${d}${h}`} role="img" aria-label={text} style={{ background: shade(n) }} onPointerEnter={() => setAt(text)} onPointerLeave={() => setAt('')} />;
        })])}
      </div></div>
      <div className="row between small muted"><span>{at || '\u00A0'}</span><span className="row" style={{ gap: 4 }}>{t('Fewer', 'أقل')}{[0, 0.25, 0.5, 0.75, 1].map((s) => <i key={s} className="swatch" style={{ background: shade(s * most) }} />)}{t('More', 'أكثر')}</span></div>
    </div>
  );
}
