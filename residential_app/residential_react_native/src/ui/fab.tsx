import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ios, useTheme } from '@/lib/theme';
import { Touch } from './basics';
import { Icon } from './icon';
import { Text } from './text';

/** Material's floating button. iPhone has the plus in the bar instead. */
export function Fab({ label, onPress, tab, testID }: { label: string; onPress: () => void; tab?: boolean; testID?: string }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  if (ios) return null;
  return (
    <View style={[styles.place, { bottom: 16 + (tab ? 0 : insets.bottom) }]}>
      <Touch testID={testID} onPress={onPress} accessibilityLabel={label} style={[styles.fab, { backgroundColor: c.chip }]}>
        <Icon name="add" size={24} color={c.onChip} />
        <Text kind="strong" color={c.onChip}>{label}</Text>
      </Touch>
    </View>
  );
}
const styles = StyleSheet.create({
  place: { position: 'absolute', end: 16, borderRadius: 16, elevation: 4 },
  fab: { height: 56, borderRadius: 16, paddingStart: 16, paddingEnd: 20, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
