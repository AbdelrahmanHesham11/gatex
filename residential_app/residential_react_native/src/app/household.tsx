import { router } from 'expo-router';
import { refresh, useGet, useHome } from '@/lib/data';
import { useT } from '@/lib/settings';
import type { Household } from '@/lib/types';
import { Avatar, Empty, Group, Row, Tag } from '@/ui/basics';
import { Fab } from '@/ui/fab';
import { BarAdd } from '@/ui/header';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

export default function HouseholdScreen() {
  const t = useT();
  const { home, id } = useHome();
  const head = home?.role !== 'household';
  const household = useGet<Household>(head ? `/v1/units/${id}/members` : null);
  const add = () => router.push('/members/new');
  if (!head) return <Screen><Empty icon="lock" title={t.onlyOwner} /></Screen>;
  return (
    <>
      <Screen onRefresh={() => refresh('/v1/units')}>
        <BarAdd label={t.addMember} onPress={add} />
        <Text color="text2">{t.householdBody}</Text>
        <Load of={household}>
          {({ members }) => (
            <Group>
              {members.map((m) => {
                const me = m.id === home?.member_id, role = m.relationship ? t[m.relationship] : t[m.role];
                return (
                  <Row
                    key={m.id} testID={`member-${m.id}`} before={<Avatar name={m.full_name} photo={m.photo_file_id} size={42} />} title={m.full_name} sub={me ? t.you(role) : role}
                    after={m.status === 'waiting' ? <Tag tone="amber">{t.statusWaiting}</Tag> : m.can_create_passes ? <Tag tone="green">{t.tagPasses}</Tag> : <Tag>{t.tagIdOnly}</Tag>}
                    onPress={me ? () => router.push('/edit-profile') : m.role === 'household' ? () => router.push(`/members/${m.id}`) : undefined}
                  />
                );
              })}
            </Group>
          )}
        </Load>
      </Screen>
      <Fab testID="add-member" label={t.addMember} onPress={add} />
    </>
  );
}
