import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useErrorText } from '@/lib/data';
import { upload } from '@/lib/files';
import { useT } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import { say } from '@/ui/ask';
import { Row } from '@/ui/basics';
import { Icon } from '@/ui/icon';
import { usePickFile } from './pick-file';

/** One document: pick it and it is uploaded right away. */
export function DocumentRow({ title, done, onUploaded, testID }: { title: string; done?: string; onUploaded: (fileId: number, name: string) => void; testID?: string }) {
  const t = useT();
  const c = useTheme();
  const text = useErrorText();
  const pickFile = usePickFile();
  const [busy, setBusy] = useState(false);
  async function choose() {
    const picked = await pickFile(title, { files: true });
    if (!picked || picked === 'remove') return;
    setBusy(true);
    try { onUploaded(await upload(picked), picked.name); } catch (error) { reportError(error); say(text(error)); } finally { setBusy(false); }
  }
  return (
    <Row
      testID={testID} icon="document" title={title} sub={busy ? t.uploading : (done ?? t.addFile)} onPress={busy ? undefined : choose}
      after={busy ? <ActivityIndicator color={c.accent} /> : done ? <Icon name="check" size={20} color={c.green} bold /> : undefined}
    />
  );
}
