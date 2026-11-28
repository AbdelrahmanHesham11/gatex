import type { TextStyle } from 'react-native';

export const colors = {
  paper: '#FBFAF7',
  surface: '#FFFFFF',
  ink: '#101418',
  inkMute: '#5A6472',
  line: '#E4E4DE',
  accent: '#0F5C4A',
  accentSoft: '#E6F0EC',
  warn: '#B4690E',
  warnSoft: '#FBF0E1',
  danger: '#B42318',
  dangerSoft: '#FBEAE8',
  success: '#067647',
  successSoft: '#E5F3EB',
  onAccent: '#FFFFFF',
  viewport: '#101418',
  viewportMute: '#8A939E',
  scrim: 'rgba(16, 20, 24, 0.36)',
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  mono: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
} as const;

export const type = {
  display: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 32, letterSpacing: -0.4 },
  title: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 24, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  captionStrong: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  overline: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  pill: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  mono: { fontFamily: fonts.mono, fontSize: 14, lineHeight: 20 },
  monoSmall: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 16 },
  monoLarge: { fontFamily: fonts.monoMedium, fontSize: 22, lineHeight: 28, letterSpacing: 4 },
} satisfies Record<string, TextStyle>;

export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

export const gutter = space[5];

export const radius = {
  input: 10,
  card: 12,
  pill: 999,
} as const;

export const icon = {
  size: 20,
  stroke: 1.75,
} as const;

export const motion = {
  duration: 150,
} as const;

export const hairline = 1;
