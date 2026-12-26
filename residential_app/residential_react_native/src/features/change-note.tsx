import { useAction } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { Button, ErrorNote, Note } from '@/ui/basics';
import { View } from 'react-native';

/** What happened to the last change that was sent to management. */
export function ChangeNote({ change, what, cancel }: { change: { status: string; reason_en: string | null; reason_ar: string | null }; what: string; cancel: () => Promise<unknown> }) {
  const t = useT();
  const f = useFormat();
  const { busy, error, run } = useAction();
  if (change.status === 'rejected') return <Note tone="red" icon="error" title={t.statusRejected}>{f.pick(change, 'reason') || what}</Note>;
  if (change.status !== 'waiting') return null;
  return (
    <Note tone="amber" icon="clock" title={t.waitingFor} action={<View style={{ alignItems: 'flex-start' }}><Button small kind="text" label={t.cancelRequest} busy={busy} onPress={() => void run(cancel)} /><ErrorNote>{error}</ErrorNote></View>}>{what}</Note>
  );
}
