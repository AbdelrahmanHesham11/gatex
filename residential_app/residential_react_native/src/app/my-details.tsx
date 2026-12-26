import { View } from 'react-native';
import { refresh, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { Unit } from '@/lib/types';
import { ltr } from '@/lib/words';
import { Avatar, Detail, Group } from '@/ui/basics';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

export default function MyDetails() {
  const t = useT();
  const f = useFormat();
  const { id } = useHome();
  const unit = useGet<Unit>(`/v1/units/${id}`);
  return (
    <Screen onRefresh={() => refresh('/v1/units')}>
      <Load of={unit}>
        {({ me, number }) => (
          <>
            <View style={{ alignItems: 'center', gap: 8 }}>
              <Avatar name={me.full_name} photo={me.photo_file_id} size={84} />
              <Text kind="title" center>{me.full_name}</Text>
              <Text kind="sub">{f.list(me.relationship ? t[me.relationship] : t[me.role], ltr(number))}</Text>
            </View>
            <Group><Detail label={t.mobile} value={f.mobile(me.contract_mobile)} /><Detail label={t.email} value={me.email ?? t.notAdded} /></Group>
            <Text kind="sub" center>{t.onlyOwner}</Text>
          </>
        )}
      </Load>
    </Screen>
  );
}
