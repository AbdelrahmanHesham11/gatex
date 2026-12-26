import { Linking } from 'react-native';
import { reportError } from '@/lib/crashes';
import { CameraOff, pick, type Picked, type Source } from '@/lib/files';
import { useT } from '@/lib/settings';
import { ask, choose, say } from '@/ui/ask';

/** Asks where from, then gives the file, "remove", or null. */
export function usePickFile() {
  const t = useT();
  return async (title: string, options: { files?: boolean; square?: boolean; remove?: boolean } = {}): Promise<Picked | 'remove' | null> => {
    const source = await choose<Source | 'remove'>(title, [
      { id: 'camera', label: t.takePhoto, icon: 'camera' }, { id: 'photos', label: t.chooseGallery, icon: 'image' },
      ...(options.files ? [{ id: 'file' as const, label: t.chooseFile, icon: 'document' as const }] : []),
      ...(options.remove ? [{ id: 'remove' as const, label: t.removePhoto, icon: 'trash' as const, danger: true }] : []),
    ], t.cancel);
    if (!source || source === 'remove') return source;
    try {
      return await pick(source, options.square);
    } catch (error) {
      if (error instanceof CameraOff) {
        if (await ask({ title: t.takePhoto, body: t.cameraOff, yes: t.openSettings, no: t.cancel })) void Linking.openSettings();
      } else {
        reportError(error);
        say(t.errors.not_valid);
      }
      return null;
    }
  };
}
