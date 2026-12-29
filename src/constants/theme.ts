import { Color } from 'expo-router';
import { createContext, useContext } from 'react';
import { useColorScheme, type ColorValue } from 'react-native';

import { accents, brightOf, type Accent, type AccentId } from './accents';

const ios = process.env.EXPO_OS === 'ios';

/**
 * Heart rate's own red, the same whatever the accent and kept apart from every accent, so it never
 * reads as one (`colors.test.ts` measures it). Never `destructive`. Plain hex, as Skia draws it:
 * `heart` for the line, its area and the glyph, `heartText` for red text, `heartHot` and `heartDeep`
 * the top and foot of a line's gradient, which stays within red rather than reaching Ember's orange.
 */
export const heartColors = {
  light: { heart: '#F2382C', heartText: '#D3261C', heartHot: '#FF6B6B', heartDeep: '#E3172E' },
  dark: { heart: '#FF453A', heartText: '#FF6150', heartHot: '#FF6B6B', heartDeep: '#E3172E' },
};

const light = {
  text: ios ? Color.ios.label : '#111114',
  textSecondary: ios ? Color.ios.secondaryLabel : '#5F6168',
  background: ios ? Color.ios.systemGroupedBackground : '#F2F2F7',
  surface: ios ? Color.ios.secondarySystemGroupedBackground : '#FFFFFF',
  separator: ios ? Color.ios.separator : '#DCDCE0',
  /** A row or control set into a card: darker than the card here, lighter in dark mode. */
  inset: ios ? Color.ios.systemGroupedBackground : '#F2F2F7',
  /** A hairline a mark sits along: the whole workout, under an exercise's stretch of it. */
  track: 'rgba(0, 0, 0, 0.1)',
  /** Sheets sit above the page, so they use the next elevation up. */
  sheet: ios ? Color.ios.secondarySystemBackground : '#F2F2F7',
  sheetGroup: ios ? Color.ios.tertiarySystemBackground : '#FFFFFF',
  destructive: ios ? Color.ios.systemRed : '#D92D32',
  /** A change for the better, as text: a lift that went up. */
  positive: '#1A7F37',
  onAccent: '#FFFFFF',
  /** Icons on `accent`: white on the deep light-page accent, black on the bright dark-page one. */
  onPageAccent: '#FFFFFF',
  ...heartColors.light,
} satisfies Record<string, ColorValue>;

const dark: typeof light = {
  text: ios ? Color.ios.label : '#F2F2F5',
  textSecondary: ios ? Color.ios.secondaryLabel : '#A0A2AA',
  background: ios ? Color.ios.systemGroupedBackground : '#000000',
  surface: ios ? Color.ios.secondarySystemGroupedBackground : '#1C1C1E',
  separator: ios ? Color.ios.separator : '#323236',
  inset: ios ? Color.ios.tertiarySystemGroupedBackground : '#2C2C2E',
  track: 'rgba(255, 255, 255, 0.16)',
  sheet: ios ? Color.ios.secondarySystemBackground : '#1C1C1E',
  sheetGroup: ios ? Color.ios.tertiarySystemBackground : '#2C2C2E',
  destructive: ios ? Color.ios.systemRed : '#FF6961',
  positive: '#3DD68C',
  onAccent: '#FFFFFF',
  onPageAccent: '#000000',
  ...heartColors.dark,
};

/**
 * Plain hex values for places that need strings, such as navigation themes, animated styles and Skia,
 * which can't draw iOS's system colours. `grid` is a chart's lines.
 */
export const hex = {
  light: {
    background: '#F2F2F7',
    surface: '#FFFFFF',
    sheet: '#F2F2F7',
    text: '#000000',
    textSecondary: '#3C3C4399',
    separator: '#C6C6C8',
    grid: '#E5E5EA',
  },
  dark: {
    background: '#000000',
    surface: '#1C1C1E',
    sheet: '#1C1C1E',
    text: '#FFFFFF',
    textSecondary: '#EBEBF599',
    separator: '#38383A',
    grid: '#38383A',
  },
};

const tint = (color: string, alpha: number) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

/** `color` a `share` of the way to white. */
const lighten = (color: string, share: number) =>
  '#' +
  [1, 3, 5]
    .map((i) => parseInt(color.slice(i, i + 2), 16))
    .map((part) => Math.round(part + (255 - part) * share).toString(16).padStart(2, '0'))
    .join('');

const withAccent = (id: AccentId) => {
  const { light: onLight, dark: onDark, gradient, blends }: Accent = accents[id];
  const bright = brightOf(id);
  return {
    light: {
      ...light,
      accent: onLight,
      accentFill: onLight,
      /** The accent at its brightest: a blend's other colour. */
      accentBright: bright,
      accentTint: tint(onLight, 0.12),
      /** Lighter than `accent` and apart from it: a mark past where it should stop. */
      accentPale: bright,
      /** Where a line in the accent ends, a little brighter: a blend's other colour. */
      accentEnd: blends ? bright : gradient.left,
      /** Accent text on `accentTint`. In dark mode the tint lifts the background, so the text lifts with it to stay readable. */
      onTint: onLight,
      gradient,
    },
    dark: {
      ...dark,
      accent: onDark,
      accentFill: onLight,
      accentBright: bright,
      accentTint: tint(onDark, 0.18),
      accentPale: lighten(bright, blends ? 0.35 : 0.55),
      accentEnd: bright,
      onTint: lighten(onDark, 0.25),
      gradient,
    },
  };
};

const palettes = Object.fromEntries((Object.keys(accents) as AccentId[]).map((id) => [id, withAccent(id)])) as Record<
  AccentId,
  ReturnType<typeof withAccent>
>;

const AccentContext = createContext<AccentId>('burgundy');

/** Set once at the root, from settings. */
export const AccentProvider = AccentContext.Provider;

/** Which accent it is, for what's drawn in it: the pictures of the body. */
export const useAccent = () => useContext(AccentContext);

export function useColors() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return palettes[useContext(AccentContext)][scheme];
}

/** The accent's bright shades, for what is black in either theme: text on it, and its tint behind text. All hex. */
export function useNightAccent() {
  const { accentBright, accentTint, onTint } = palettes[useContext(AccentContext)].dark;
  return { bright: accentBright, tint: accentTint, text: onTint };
}

/** Which accent is in use, for a picture made in each. */
export const useAccentId = () => useContext(AccentContext);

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
  sheet: 16,
  /** The gradient card Claude's work shows on. */
  hero: 32,
  pill: 999,
} as const;
