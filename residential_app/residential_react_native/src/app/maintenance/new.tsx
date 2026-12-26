import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useAction, useErrorText, useHome } from '@/lib/data';
import { upload } from '@/lib/files';
import { useT } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import { categories, type Category } from '@/lib/types';
import { ltr } from '@/lib/words';
import { say } from '@/ui/ask';
import { Button, ErrorNote, SectionTitle, Touch } from '@/ui/basics';
import { Field } from '@/ui/form';
import { CloseButton } from '@/ui/header';
import { Icon } from '@/ui/icon';
import { Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { usePickFile } from '@/features/pick-file';

interface Shot { uri: string; id?: number }

export default function NewRequest() {
  const t = useT();
  const c = useTheme();
  const text = useErrorText();
  const { id } = useHome();
  const pickFile = usePickFile();
  const [category, setCategory] = useState<Category>();
  const [description, setDescription] = useState('');
  const [shots, setShots] = useState<Shot[]>([]);
  const [sent, setSent] = useState<{ id: number; request_no: number }>();
  const { busy, error, run } = useAction();

  async function addPhoto() {
    const picked = await pickFile(t.addPhoto);
    if (!picked || picked === 'remove') return;
    setShots((x) => [...x, { uri: picked.uri }]);
    try {
      const fileId = await upload(picked);
      setShots((x) => x.map((s) => (s.uri === picked.uri ? { ...s, id: fileId } : s)));
    } catch (e) {
      setShots((x) => x.filter((s) => s.uri !== picked.uri));
      say(text(e));
    }
  }
  async function send() {
    const made = await run(() => api.post<{ id: number; request_no: number }>('/v1/maintenance', { unit_id: id, category, description: description.trim(), photo_file_ids: shots.map((s) => s.id) }));
    if (!made) return;
    void refresh('/v1/maintenance');
    setSent(made.value);
  }
  if (sent) {
    return (
      <Screen footer={<><Button testID="track" label={t.trackRequest} onPress={() => router.replace(`/maintenance/${sent.id}`)} /><Button kind="text" label={t.done} onPress={() => router.back()} /></>}>
        <View style={styles.sent}>
          <View style={[styles.mark, { backgroundColor: c.greenSoft }]}><Icon name="check" size={34} color={c.green} bold /></View>
          <Text kind="title" center>{t.requestSent}</Text>
          <Text kind="strong" color="accent">{ltr(`#R-${sent.request_no}`)}</Text>
          <Text color="text2" center>{t.requestSentBody}</Text>
        </View>
      </Screen>
    );
  }
  const ready = category && description.trim().length >= 5 && shots.every((s) => s.id);
  return (
    <Screen footer={<><ErrorNote>{error}</ErrorNote><Button testID="send-request" label={t.sendRequest} onPress={send} busy={busy} disabled={!ready} /></>}>
      <CloseButton />
      <View>
        <SectionTitle>{t.whatFix}</SectionTitle>
        <View accessibilityRole="radiogroup" style={styles.tiles}>
          {categories.map((x) => {
            const on = x === category;
            return (
              <Touch
                key={x} testID={`category-${x}`} onPress={() => setCategory(x)} accessibilityLabel={t[x]} accessibilityRole="radio" accessibilityState={{ selected: on, checked: on }}
                style={[styles.tile, { backgroundColor: on ? c.accentSoft : c.card, borderColor: on ? c.accent : c.line }]}>
                <Icon name={x} size={24} color={on ? c.accent : c.text} />
                <Text kind="small" center color={on ? 'accent' : 'text'} numberOfLines={2} maxFontSizeMultiplier={1.3}>{t[x]}</Text>
              </Touch>
            );
          })}
        </View>
      </View>
      <Field testID="description" label={t.describe} placeholder={t.describeHint} multiline maxLength={300} value={description} onChangeText={setDescription} hint={ltr(`${description.length}/300`)} />
      <View>
        <SectionTitle>{t.photos}</SectionTitle>
        <View style={styles.photos}>
          {shots.map((s, i) => (
            <View key={s.uri} style={styles.shot}>
              <Image source={s.uri} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={t.requestPhotoLabel(i + 1)} />
              {!s.id && <View style={styles.wait}><ActivityIndicator color="#FFFFFF" /></View>}
              <Touch onPress={() => setShots((x) => x.filter((y) => y !== s))} accessibilityLabel={`${t.remove}: ${t.requestPhotoLabel(i + 1)}`} hitSlop={10} style={styles.drop}><Icon name="close" size={14} color="#FFFFFF" bold /></Touch>
            </View>
          ))}
          {shots.length < 3 && (
            <Touch testID="add-photo" onPress={() => void addPhoto()} accessibilityLabel={t.addPhoto} style={[styles.shot, styles.add, { borderColor: c.lineStrong }]}><Icon name="camera" size={24} color={c.text2} /><Text kind="small" center numberOfLines={1}>{t.addPhoto}</Text></Touch>
          )}
        </View>
        <Text kind="small" style={{ margin: 8, marginStart: 4 }}>{t.photosHint}</Text>
      </View>
    </Screen>
  );
}
const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '31.6%', flexGrow: 1, minHeight: 86, borderRadius: 18, borderWidth: 1.5, padding: 8, alignItems: 'center', justifyContent: 'center', gap: 8 },
  photos: { flexDirection: 'row', gap: 8 },
  shot: { width: 100, height: 100, borderRadius: 18, overflow: 'hidden' },
  add: { borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 6 },
  wait: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  drop: { position: 'absolute', top: 6, end: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  sent: { alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 120 },
  mark: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
});
