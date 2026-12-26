import Constants from 'expo-constants';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { activeUnits, queries, refresh, signOut, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useSettings, type Language, type ThemeChoice } from '@/lib/settings';
import type { Household, Me } from '@/lib/types';
import { ltr } from '@/lib/words';
import { ask } from '@/ui/ask';
import { Avatar, Group, RoundButton, Row } from '@/ui/basics';
import { Segments } from '@/ui/form';
import { Icon, type IconName } from '@/ui/icon';
import { useTheme } from '@/lib/theme';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { openLegal } from '@/features/legal';

export default function Profile() {
  const { t, language, theme, setLanguage, setTheme } = useSettings();
  const f = useFormat();
  const { me, home, id, unit } = useHome();
  const head = !!home && home.role !== 'household';
  const household = useGet<Household>(head ? `/v1/units/${id}/members` : null);
  if (!home) return null;

  // Also on the server: it writes notifications and codes in this language
  const remember = (change: Partial<Pick<Me, 'language' | 'theme'>>) => {
    queries.setQueryData<Me>(['/v1/me'], (x) => x && { ...x, ...change });
    api.patch('/v1/me', change).catch(() => {});
  };
  const changeLanguage = (next: Language) => { setLanguage(next); remember({ language: next }); };
  const changeTheme = (next: ThemeChoice) => { setTheme(next); remember({ theme: next }); };
  const leave = async () => { if (await ask({ title: t.signOutAsk, body: t.signOutBody, yes: t.signOut, no: t.cancel, danger: true })) await signOut(); };
  const details = () => router.push(head ? '/edit-profile' : '/my-details');
  return (
    <Screen top tab onRefresh={() => refresh('/v1/me', '/v1/units')} gap={22}>
      <View style={styles.top}>
        <Avatar name={home.full_name} photo={unit?.me.photo_file_id} size={64} />
        <View style={{ flex: 1 }}>
          <Text kind="title">{home.full_name}</Text>
          <Text kind="sub">{f.list(home.relationship ? t[home.relationship] : t[home.role], ltr(home.number))}</Text>
        </View>
        <RoundButton testID="edit-profile" icon={head ? 'edit' : 'person'} label={head ? t.editProfile : t.myDetails} onPress={details} />
      </View>
      <Group title={t.myHome}>
        <Row testID="apartments" icon="building" title={t.myApartments} value={String(activeUnits(me).length)} onPress={() => router.push('/apartments')} />
        {head && <Row testID="household" icon="people" title={t.householdMembers} value={household.data ? String(household.data.members.length) : undefined} onPress={() => router.push('/household')} />}
      </Group>
      <Group title={t.appSettings}>
        <Choice icon="globe" label={t.language}><Segments testID="language" options={[{ id: 'en', label: 'English' }, { id: 'ar', label: 'عربي' }]} value={language} onChange={changeLanguage} /></Choice>
        <Choice icon="theme" label={t.appearance}><Segments testID="theme" options={[{ id: 'dark', label: t.dark }, { id: 'light', label: t.light }, { id: 'system', label: t.auto }]} value={theme} onChange={changeTheme} /></Choice>
        <Row icon="bell" title={t.notifications} onPress={() => router.push('/notifications')} />
      </Group>
      <Group title={t.support}>
        <Row testID="help" icon="help" title={t.help} onPress={() => router.push('/help')} />
        <Row testID="terms" icon="document" title={t.terms} onPress={() => openLegal('terms')} />
        <Row testID="privacy" icon="lock" title={t.privacy} onPress={() => openLegal('privacy')} />
      </Group>
      <Group title={t.account}>
        {me && <Row testID="sign-in-number" icon="phone" title={t.signInNumberTitle} sub={f.mobile(me.mobile)} value={t.change} onPress={() => router.push('/change-sign-in-number')} />}
        <Row testID="sign-out" icon="signOut" title={t.signOut} danger onPress={() => void leave()} />
        <Row testID="delete-account" icon="trash" title={t.deleteAccount} danger onPress={() => router.push('/delete-account')} />
      </Group>
      <Text kind="small" center>{t.version(Constants.expoConfig?.version ?? '1.0')}</Text>
    </Screen>
  );
}

function Choice({ icon, label, children }: { icon: IconName; label: string; children: React.ReactNode }) {
  const c = useTheme();
  return (
    <View style={styles.choice}>
      <View style={styles.choiceName}><Icon name={icon} size={22} color={c.accent} /><Text>{label}</Text></View>
      {children}
    </View>
  );
}
const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  choice: { padding: 16, paddingTop: 14, gap: 12 },
  choiceName: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
