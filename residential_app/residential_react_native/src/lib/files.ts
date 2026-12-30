import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { api } from './api';

export interface Picked { uri: string; name: string; pdf: boolean }

/** At most 2000 pixels wide or high, and always JPEG: the API doesn't take the iPhone's HEIC. Also drops the place it was taken. */
async function asJpeg(uri: string, width: number, height: number): Promise<string> {
  const picture = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > 2000) picture.resize(width >= height ? { width: 2000 } : { height: 2000 });
  const saved = await (await picture.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return saved.uri;
}

export type Source = 'camera' | 'photos' | 'file';
/** Null when the person changed their mind. Throws CameraOff when the camera isn't allowed. */
export async function pick(source: Source, square = false): Promise<Picked | null> {
  if (source === 'file') {
    const chosen = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (chosen.canceled) return null;
    const { uri, name, mimeType } = chosen.assets[0];
    if (mimeType === 'application/pdf') return { uri, name, pdf: true };
    const { width, height } = await ImageManipulator.manipulate(uri).renderAsync();
    return { uri: await asJpeg(uri, width, height), name, pdf: false };
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: square, aspect: square ? [1, 1] : undefined, quality: 1 };
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new CameraOff();
  const chosen = await (source === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  if (chosen.canceled) return null;
  const { uri, width, height, fileName } = chosen.assets[0];
  return { uri: await asJpeg(uri, width, height), name: fileName ?? 'photo.jpg', pdf: false };
}
export class CameraOff extends Error {}

// When the step after the upload fails, trying again sends the same file number and not a second copy
const uploaded = new WeakMap<Picked, number>();
export async function upload(picked: Picked): Promise<number> {
  const id = uploaded.get(picked) ?? (await api.upload(new File(picked.uri))).id;
  uploaded.set(picked, id);
  return id;
}
