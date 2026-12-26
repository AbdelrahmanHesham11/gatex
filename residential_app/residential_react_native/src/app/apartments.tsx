import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { activeUnits, refresh, switchHome, useErrorText, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { ltr } from '@/lib/words';
import { say } from '@/ui/ask';
import { Button, Group, Row, Tag } from '@/ui/basics';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

export default function Apartments() {
  const t = useT();
  const f = useFormat();
  const text = useErrorText();
  const { me, id } = useHome();
  const [moving, setMoving] = useState<number | null>(null);
  const change = async (unitId: number) => {
    setMoving(unitId);
    try { await switchHome(unitId); } catch (e) { say(text(e)); } finally { setMoving(null); }
  };
  return (
    <Screen onRefresh={() => refresh('/v1/me')}>
      <Text color="text2">{t.apartmentsBody}</Text>
      <Group>
        {activeUnits(me).map((u) => (
          <Row
            key={u.unit_id} testID={`unit-${u.unit_id}`} icon="home" title={ltr(u.number)} sub={f.list(u.compound, u.relationship ? t[u.relationship] : t[u.role])}
            onPress={u.unit_id === id ? undefined : () => void change(u.unit_id)} after={moving === u.unit_id ? <ActivityIndicator /> : u.unit_id === id ? <Tag tone="green">{t.currentHome}</Tag> : undefined}
          />
        ))}
      </Group>
      <Button testID="add-apartment" kind="tonal" icon="add" label={t.addApartment} onPress={() => router.push('/access-requests/new')} />
    </Screen>
  );
}
