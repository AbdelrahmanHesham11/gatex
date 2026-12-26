import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { refresh, signOut, useGet, useMe } from '@/lib/data';
import { useSettings } from '@/lib/settings';
import type { AccessRequest } from '@/lib/types';
import { ltr } from '@/lib/words';
import { Button, Group, Note, Row } from '@/ui/basics';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { RequestTag } from '@/features/request-tag';

/** Signed in, but no home yet. */
export default function Join() {
  const { t, language, setLanguage } = useSettings();
  const { data: me } = useMe();
  const requests = useGet<{ requests: AccessRequest[] }>('/v1/access-requests');
  const waiting = me?.units.filter((u) => u.status === 'waiting') ?? [];
  return (
    <Screen
      top onRefresh={() => refresh('/v1/me', '/v1/access-requests')}
      footer={<Button testID="join-start" label={t.joinStart} onPress={() => router.push('/access-requests/new')} />}>
      <View style={styles.top}>
        <Button small kind="text" label={t.signOut} onPress={() => void signOut()} />
        <Button small kind="text" label={t.otherLanguage} onPress={() => setLanguage(language === 'ar' ? 'en' : 'ar')} />
      </View>
      <Text kind="hero">{t.joinTitle}</Text>
      <Text color="text2">{t.joinBody}</Text>
      {waiting.map((u) => <Note key={u.member_id} tone="amber" icon="clock" title={t.waitingMember(`${ltr(u.number)} ${u.compound}`)} />)}
      <Load of={requests}>
        {({ requests }) => (
          <Group title={t.myRequests}>
            {requests.map((r) => <Row key={r.id} testID={`request-${r.id}`} icon="home" title={ltr(r.unit_number)} sub={t[r.role]} after={<RequestTag status={r.status} />} onPress={() => router.push(`/access-requests/${r.id}`)} />)}
          </Group>
        )}
      </Load>
      <Note tone="grey" icon="people" title={t.joinInvited}>{t.joinInvitedBody}</Note>
    </Screen>
  );
}
const styles = StyleSheet.create({ top: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -10 } });
