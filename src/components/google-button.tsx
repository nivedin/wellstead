import { Canvas, Group, Path, Skia, useCanvasRef } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { PressScale } from '@/components/press-scale';
import { radius, spacing } from '@/constants/theme';
import { onReturn } from '@/lib/in-front';

/** Google's "G", drawn on a 48-unit square. */
const mark = [
  [
    '#EA4335',
    'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z',
  ],
  [
    '#4285F4',
    'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z',
  ],
  [
    '#FBBC05',
    'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z',
  ],
  [
    '#34A853',
    'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z',
  ],
].map(([color, d]) => ({ color, path: Skia.Path.MakeFromSVGString(d)! }));

export function GoogleMark({ size }: { size: number }) {
  const ref = useCanvasRef();
  // Its own sheet is one of the things they come back from.
  useEffect(() => (process.env.EXPO_OS === 'android' ? onReturn(() => ref.current?.redraw()) : undefined), [ref]);
  return (
    <Canvas ref={ref} style={{ width: size, height: size }}>
      <Group transform={[{ scale: size / 48 }]}>
        {mark.map(({ color, path }) => (
          <Path key={color} path={path} color={color} />
        ))}
      </Group>
    </Canvas>
  );
}

/** Google's own colours for the button, which its branding asks for in either theme. */
const themes = {
  light: { background: '#FFFFFF', border: '#747775', text: '#1F1F1F' },
  dark: { background: '#131314', border: '#8E918F', text: '#E3E3E3' },
};

/**
 * "Continue with Google", as Google's branding draws it. Shows a spinner while `busy`. `dark` is
 * which of its two it is, whatever the phone's own theme: on a dark surface either can stand.
 */
export function GoogleButton({
  onPress,
  busy = false,
  dark,
  style,
  onLayout,
  maxFontSizeMultiplier,
}: {
  onPress: () => void;
  busy?: boolean;
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Its size as laid out, which grows with the text size: Apple's button beside it matches its height. */
  onLayout?: (event: LayoutChangeEvent) => void;
  /** How far its title follows the text size. */
  maxFontSizeMultiplier?: number;
}) {
  const scheme = useColorScheme();
  const theme = themes[(dark ?? scheme === 'dark') ? 'dark' : 'light'];
  return (
    <PressScale
      accessibilityLabel="Continue with Google"
      accessibilityState={{ busy }}
      disabled={busy}
      onPress={onPress}
      onLayout={onLayout}
      scale={0.96}
      style={[styles.button, { backgroundColor: theme.background, borderColor: theme.border }, style]}>
      <View style={styles.mark}>{busy ? <ActivityIndicator color={theme.text} /> : <GoogleMark size={20} />}</View>
      <Text maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.title, { color: theme.text }]}>
        Continue with Google
      </Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  button: {
    // A least height, so a larger text size grows the button and isn't cut off by it.
    minHeight: 50,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm + 2,
    borderWidth: 1,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    paddingHorizontal: 20,
  },
  mark: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '600' },
});
