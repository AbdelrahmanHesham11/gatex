import { Platform, useColorScheme } from 'react-native';

const dark = {
  dark: true,
  bg: '#161514', card: '#222120', raised: '#2A2826', selected: '#34312E',
  line: '#34312E', lineStrong: '#4A4541',
  text: '#F4ECE1', text2: '#B5A999', disabled: '#8F857A',
  accent: '#C8863A', accentSoft: '#3A2A20', onAccent: '#1C1B1A',
  primary: '#F7F1E8', onPrimary: '#1C1B1A',
  chip: '#E8D9C4', onChip: '#1C1B1A',
  avatar: '#E8D9C4', onAvatar: '#4A2F1E',
  green: '#7FB98A', greenSoft: '#1F3324',
  red: '#E07A6B', redSoft: '#3A1F1B', onRed: '#1C1B1A',
  amber: '#E3B25B', amberSoft: '#3B2F1A',
  grey: '#CFC5B8', greySoft: '#2E2B28',
  yellow: '#D9C27A', yellowSoft: '#2B2A1E',
  blue: '#8FB7C4', blueSoft: '#1E2A2B',
};

export type Theme = typeof dark;

const light: Theme = {
  dark: false,
  bg: '#EFEDE8', card: '#FFFFFF', raised: '#F1EADF', selected: '#ECE3D6',
  line: '#ECE3D6', lineStrong: '#D6CABB',
  text: '#1F1B17', text2: '#6E6155', disabled: '#8F8274',
  accent: '#9A5B1E', accentSoft: '#F7E7DB', onAccent: '#FFFFFF',
  primary: '#2A211B', onPrimary: '#FFF8EF',
  chip: '#E8D9C4', onChip: '#1C1B1A',
  avatar: '#E8D9C4', onAvatar: '#4A2F1E',
  green: '#2F7A43', greenSoft: '#E2F1E5',
  red: '#B8402F', redSoft: '#FBE3DE', onRed: '#FFFFFF',
  amber: '#85590C', amberSoft: '#FBEFD6',
  grey: '#5A4E43', greySoft: '#E8E0D4',
  yellow: '#75600F', yellowSoft: '#F6F0D8',
  blue: '#2E6A7C', blueSoft: '#E1EEF1',
};

/** The same in both themes: the brown news card and the paper ticket. */
export const brown = { bg: '#5B3F2E', text: '#F7F1E8', text2: '#EADFD1', soft: 'rgba(247,241,232,0.16)' };
export const paper = { bg: '#F3EBDF', text: '#1C1B1A', text2: '#6B5D50', line: '#D8CBB9' };

export const useTheme = () => (useColorScheme() === 'light' ? light : dark);

export const ios = Platform.OS === 'ios';
export type Tone = 'accent' | 'green' | 'red' | 'amber' | 'grey' | 'yellow' | 'blue';
export const toneOf = (c: Theme, tone: Tone) => ({ fg: c[tone], bg: c[`${tone}Soft`] });
