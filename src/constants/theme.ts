import { Color } from 'expo-router';
import { useColorScheme, type ColorValue } from 'react-native';

const ios = process.env.EXPO_OS === 'ios';

const burgundy = '#8C1D40';

const light = {
  text: ios ? Color.ios.label : '#111114',
  textSecondary: ios ? Color.ios.secondaryLabel : '#5F6168',
  background: ios ? Color.ios.systemGroupedBackground : '#F2F2F7',
  surface: ios ? Color.ios.secondarySystemGroupedBackground : '#FFFFFF',
  separator: ios ? Color.ios.separator : '#DCDCE0',
  accent: burgundy,
  accentFill: burgundy,
  accentTint: 'rgba(140, 29, 64, 0.12)',
  onAccent: '#FFFFFF',
} satisfies Record<string, ColorValue>;

const dark: typeof light = {
  text: ios ? Color.ios.label : '#F2F2F5',
  textSecondary: ios ? Color.ios.secondaryLabel : '#A0A2AA',
  background: ios ? Color.ios.systemGroupedBackground : '#000000',
  surface: ios ? Color.ios.secondarySystemGroupedBackground : '#1C1C1E',
  separator: ios ? Color.ios.separator : '#323236',
  accent: '#E0607E',
  accentFill: burgundy,
  accentTint: 'rgba(224, 96, 126, 0.18)',
  onAccent: '#FFFFFF',
};

/** Plain hex values for places that need strings, such as navigation themes and animated styles. */
export const hex = {
  light: { accent: burgundy, background: '#F2F2F7', surface: '#FFFFFF', text: '#000000', separator: '#C6C6C8' },
  dark: { accent: '#E0607E', background: '#000000', surface: '#1C1C1E', text: '#FFFFFF', separator: '#38383A' },
};

export function useColors() {
  return useColorScheme() === 'dark' ? dark : light;
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radius = {
  input: 8,
  group: 12,
  pill: 999,
} as const;
