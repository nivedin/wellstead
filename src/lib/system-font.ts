import { matchFont, type SkFont } from '@shopify/react-native-skia';

/** The phone's own font, for Skia: on Android it's found only by its family, and a font not found draws nothing. */
export const systemFont = (fontSize: number, fontWeight: '500' | '600' | '700') =>
  matchFont({ fontFamily: process.env.EXPO_OS === 'ios' ? 'System' : 'sans-serif', fontSize, fontWeight });

const heavy = new Map<number, SkFont>();

/** About how wide a line of it is, heavy, at this size. */
export function heavyWidth(text: string, size: number): number {
  const font = heavy.get(size) ?? systemFont(size, '700');
  heavy.set(size, font);
  return font.getGlyphWidths(font.getGlyphIDs(text)).reduce((sum, width) => sum + width, 0);
}
