import { Linking, View } from 'react-native';
import { useT } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import { storeUrl } from '@/lib/version';
import { Button } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';

/** Takes the place of the whole app when this version is too old for the server. */
export function UpdateApp() {
  const t = useT();
  const c = useTheme();
  return (
    <Screen top footer={storeUrl && <Button testID="update" label={t.getUpdate} onPress={() => void Linking.openURL(storeUrl!).catch(() => {})} />}>
      <View style={{ marginTop: 48 }}><Icon name="update" size={44} color={c.accent} /></View>
      <Text kind="hero">{t.updateTitle}</Text>
      <Text color="text2">{t.updateBody}</Text>
    </Screen>
  );
}
