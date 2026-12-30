import { useState } from 'react';
import { Linking, View } from 'react-native';
import { refresh, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import type { Question } from '@/lib/types';
import { Empty, Group, Row, Touch } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { call, useOffice } from '@/features/contact';

export default function Help() {
  const t = useT();
  const { id, home } = useHome();
  const { compound, hours } = useOffice();
  const help = useGet<{ questions: Question[] }>(`/v1/help?unit_id=${id}`);
  const contacts = !!(compound?.security_phone || compound?.office_phone || compound?.email);
  return (
    <Screen onRefresh={() => refresh('/v1/help', '/v1/units')} gap={22}>
      <Group title={t.contactOf(home?.compound ?? '')}>
        {compound?.security_phone && <Row testID="call-security" icon="shield" title={t.security} sub={t.allDay} onPress={() => call(compound.security_phone!)} />}
        {compound?.office_phone && <Row testID="call-office" icon="phone" title={t.callTheOffice} sub={hours} onPress={() => call(compound.office_phone!)} />}
        {compound?.email && <Row icon="email" title={t.emailOffice} sub={compound.email} onPress={() => void Linking.openURL(`mailto:${compound.email}`).catch(() => {})} />}
      </Group>
      <Load of={help}>{({ questions }) => (questions.length || contacts || !compound
        ? <Group title={t.questions}>{questions.map((q) => <Answer key={q.id} q={q} />)}</Group>
        : <Empty icon="help" title={t.noHelp} body={t.noHelpBody} />)}</Load>
    </Screen>
  );
}

function Answer({ q }: { q: Question }) {
  const f = useFormat();
  const [open, setOpen] = useState(false);
  return (
    <Touch testID={`question-${q.id}`} onPress={() => setOpen(!open)} accessibilityState={{ expanded: open }} accessibilityLabel={f.pick(q, 'question')} style={{ padding: 16, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text kind="strong" style={{ flex: 1 }}>{f.pick(q, 'question')}</Text>
        <Icon name={open ? 'up' : 'down'} size={16} bold />
      </View>
      {open && <Text color="text2" style={{ fontSize: 15 }}>{f.pick(q, 'answer')}</Text>}
    </Touch>
  );
}
