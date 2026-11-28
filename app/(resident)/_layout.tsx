import { Tabs } from 'expo-router';
import { History, House } from 'lucide-react-native';
import { colors, fonts, hairline, icon } from '../../theme/tokens';

const hiddenRoute = {
  tabBarButton: () => null,
  tabBarItemStyle: { display: 'none' as const },
  tabBarStyle: { display: 'none' as const },
};

export default function ResidentLayout() {
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.paper },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.inkMute,
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: hairline,
          borderTopColor: colors.line,
          elevation: 0,
          shadowOpacity: 0,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <House size={icon.size} color={color} strokeWidth={icon.stroke} />,
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarIcon: ({ color }) => <History size={icon.size} color={color} strokeWidth={icon.stroke} />,
        }}
      />
      <Tabs.Screen name="new-pass" options={hiddenRoute} />
      <Tabs.Screen name="pass/[id]" options={hiddenRoute} />
    </Tabs>
  );
}
