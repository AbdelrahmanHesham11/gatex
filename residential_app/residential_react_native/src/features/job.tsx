import { useT } from '@/lib/settings';
import type { Job } from '@/lib/types';
import { Tag } from '@/ui/basics';

export function JobTag({ status }: { status: Job['status'] }) {
  const t = useT();
  return status === 'closed' ? <Tag tone="green">{t.closed}</Tag> : status === 'in_progress' ? <Tag tone="accent">{t.in_progress}</Tag> : <Tag>{t.received}</Tag>;
}
