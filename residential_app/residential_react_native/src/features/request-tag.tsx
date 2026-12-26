import { useT } from '@/lib/settings';
import type { RequestStatus } from '@/lib/types';
import { Tag } from '@/ui/basics';

export function RequestTag({ status }: { status: RequestStatus }) {
  const t = useT();
  const [label, tone] = ({
    waiting: [t.statusWaiting, 'amber'], document_needed: [t.statusNeeded, 'amber'], approved: [t.statusApproved, 'green'],
    rejected: [t.statusRejected, 'red'], cancelled: [t.statusCancelled, 'grey'],
  } as const)[status];
  return <Tag tone={tone}>{label}</Tag>;
}
