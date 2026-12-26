import { useT } from '@/lib/settings';
import type { Pass } from '@/lib/types';
import { Tag } from '@/ui/basics';

export function PassTag({ pass, today }: { pass: Pick<Pass, 'status' | 'visit_date'>; today: string }) {
  const t = useT();
  if (pass.status === 'active') return pass.visit_date <= today ? <Tag tone="green">{t.tagActive}</Tag> : <Tag>{t.tagScheduled}</Tag>;
  return pass.status === 'entered' ? <Tag tone="green">{t.tagVisited}</Tag> : pass.status === 'missed' ? <Tag>{t.tagMissed}</Tag> : <Tag tone="red">{t.tagCancelled}</Tag>;
}
