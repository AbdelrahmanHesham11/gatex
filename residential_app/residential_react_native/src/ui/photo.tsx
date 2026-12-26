import { Image, type ImageStyle } from 'expo-image';
import { useEffect, useState } from 'react';
import type { StyleProp } from 'react-native';
import { API, freshToken } from '@/lib/api';

/** A private file: it is asked for with the person's token, and kept on the phone until they sign out. */
export function Photo({ id, style, label }: { id: number; style?: StyleProp<ImageStyle>; label?: string }) {
  const [token, setToken] = useState<string>();
  useEffect(() => {
    let here = true;
    freshToken().then((x) => here && setToken(x), () => {});
    return () => { here = false; };
  }, [id]);
  return (
    <Image
      style={style} contentFit="cover" transition={150} accessible={!!label} accessibilityLabel={label} cachePolicy="disk"
      source={token ? { uri: `${API}/v1/files/${id}`, headers: { Authorization: `Bearer ${token}` }, cacheKey: `file-${id}` } : null}
    />
  );
}
