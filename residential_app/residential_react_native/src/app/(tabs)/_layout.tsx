import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useT } from '@/lib/settings';
import { ios, useTheme } from '@/lib/theme';
import { TabBar } from '@/ui/tab-bar';

export default ios ? AppleTabs : MaterialTabs;

/** A glass bar that gets smaller while reading. */
function AppleTabs() {
  const t = useT();
  const c = useTheme();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="(home)" options={{ title: t.home }} />
      <Tabs.Screen name="visitors" options={{ title: t.visitors }} />
      <Tabs.Screen name="facilities" options={{ title: t.facilities }} />
      <Tabs.Screen name="profile" options={{ title: t.profile }} />
    </Tabs>
  );
}

/** Material's navigation bar. */
function MaterialTabs() {
  const t = useT();
  const c = useTheme();
  const { Trigger } = NativeTabs;
  return (
    <NativeTabs
      labelVisibilityMode="labeled" tintColor={c.accent} backgroundColor={c.card} indicatorColor={c.chip}
      iconColor={{ default: c.text2, selected: c.onChip }} labelStyle={{ default: { color: c.text2 }, selected: { color: c.text } }}>
      <Trigger name="(home)"><Trigger.Icon md="home" /><Trigger.Label>{t.home}</Trigger.Label></Trigger>
      <Trigger name="visitors"><Trigger.Icon md="group" /><Trigger.Label>{t.visitors}</Trigger.Label></Trigger>
      <Trigger name="facilities"><Trigger.Icon md="pool" /><Trigger.Label>{t.facilities}</Trigger.Label></Trigger>
      <Trigger name="profile"><Trigger.Icon md="account_circle" /><Trigger.Label>{t.profile}</Trigger.Label></Trigger>
    </NativeTabs>
  );
}
