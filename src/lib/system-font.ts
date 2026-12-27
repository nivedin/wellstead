import { matchFont } from '@shopify/react-native-skia';

/** The phone's own font, for Skia: on Android it's found only by its family, and a font not found draws nothing. */
export const systemFont = (fontSize: number, fontWeight: '600' | '700') =>
  matchFont({ fontFamily: process.env.EXPO_OS === 'ios' ? 'System' : 'sans-serif', fontSize, fontWeight });
