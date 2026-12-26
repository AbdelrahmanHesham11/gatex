import { api } from '@/lib/api';
import { refresh, useAction, useGet } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { NumberChange } from '@/lib/types';
import { Button, Empty, ErrorNote } from '@/ui/basics';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

/** Somebody asked to move my account to another number. If it wasn't me, I can stop it here. */
export default function LoginChange() {
  const t = useT();
  const f = useFormat();
  const open = useGet<{ change: NumberChange | null }>('/v1/me/sign-in-number');
  const { busy, error, run } = useAction();
  const stop = async (id: number) => { await run(() => api.delete(`/v1/me/sign-in-number?id=${id}`)); await refresh('/v1/me'); };
  return (
    <Load of={open}>
      {({ change }) => change
        ? <Screen footer={<><ErrorNote>{error}</ErrorNote><Button testID="stop" kind="danger" label={t.stopIt} busy={busy} onPress={() => void stop(change.id)} /></>}>
            <Text kind="title">{t.signInNumberTitle}</Text>
            <Text>{change.apply_after ? t.signInNumberBody(f.mobile(change.new_mobile), f.moment(change.apply_after)) : t.signInNumberAsked(f.mobile(change.new_mobile))}</Text>
            <Text color="text2">{t.notYou}</Text>
          </Screen>
        : <Screen><Empty icon="shield" title={t.noNumberChange} /></Screen>}
    </Load>
  );
}
