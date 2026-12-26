import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';
import { useSettings } from '@/lib/settings';
import { useTheme, type Theme } from '@/lib/theme';

const sizes = {
  hero: { fontSize: 34, lineHeight: 40 },
  title: { fontSize: 27, lineHeight: 33 },
  heading: { fontSize: 21, lineHeight: 27 },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  sub: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18 },
  tag: { fontSize: 12.5, lineHeight: 17, fontWeight: '600' },
} as const;
export type TextKind = keyof typeof sizes;
type Colour = 'text' | 'text2' | 'accent' | 'red' | 'green' | 'disabled';

export const serif = (rtl: boolean) => (rtl ? 'NotoNaskhArabic' : 'Fraunces');

export function Text({ kind = 'body', color, center, style, ...props }: TextProps & { kind?: TextKind; color?: Colour | (string & {}); center?: boolean }) {
  const c = useTheme();
  const { rtl } = useSettings();
  const heading = kind === 'hero' || kind === 'title' || kind === 'heading';
  const size = sizes[kind];
  return (
    <NativeText
      accessibilityRole={heading ? 'header' : undefined}
      maxFontSizeMultiplier={heading ? 1.5 : 2}
      {...props}
      style={[
        size, { color: c[(color ?? (kind === 'sub' || kind === 'small' ? 'text2' : 'text')) as keyof Theme] as string ?? color, textAlign: center ? 'center' : 'left' },
        heading && { fontFamily: serif(rtl) },
        heading && rtl && { lineHeight: size.fontSize * 1.5 }, // Naskh letters are taller
        styles.shrink, style,
      ]}
    />
  );
}
const styles = StyleSheet.create({ shrink: { flexShrink: 1 } });
