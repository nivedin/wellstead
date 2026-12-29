import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { PixelRatio, View, type StyleProp, type ViewStyle } from 'react-native';

import { stillsOf } from '@/components/body/stills';
import { accents, brightOf, type AccentId } from '@/constants/accents';
import { useColors } from '@/constants/theme';

import type { BarLoad, BarLook, DayPlate } from './bar-scene';

type Pictured = BarLoad | { medal: number } | DayPlate;

export const barStill = stillsOf(async (gl) => {
  const { createBarStills } = await import('./bar-scene');
  const bar = createBarStills(gl);
  return (what: Pictured, look: BarLook, width: number, height: number) =>
    bar.draw(what, look, width, height);
});

/** The bar in the accent. */
export function useBarLook(): BarLook {
  const { accentFill, accentBright, gradient } = useColors();
  return useMemo(
    () => ({ paint: accentFill, bright: gradient.left, behind: accentBright }),
    [accentFill, accentBright, gradient.left],
  );
}

/** The same for an accent, where nothing's on screen to take it from. */
export const barLookOf = (accent: AccentId): BarLook => ({
  paint: accents[accent].light,
  bright: accents[accent].gradient.left,
  behind: brightOf(accent),
});

/** The bar beside a row's words. A short streak's plate fills the height, so a row is at least as tall. */
export const ROW_BAR = { width: 148, height: 112 };

type Size = { width: number; height: number };

const inPixels = ({ width, height }: Size) =>
  [PixelRatio.getPixelSizeForLayoutSize(width), PixelRatio.getPixelSizeForLayoutSize(height)] as const;
/** A picture of it so large. It's drawn once, however often it's asked for. */
export const drawBar = (what: Pictured, look: BarLook, size: Size) => barStill(what, look, ...inPixels(size));

function useStill(key: string, look: BarLook, size: Size | undefined): string | null {
  const [uri, setUri] = useState(() => (size && barStill.there(JSON.parse(key), look, ...inPixels(size))) ?? null);
  const { width, height } = size ?? { width: 0, height: 0 };
  useEffect(() => {
    if (width === 0) return;
    // In another colour before this one's drawn, it isn't wanted any more.
    return barStill.want(setUri, JSON.parse(key), look, ...inPixels({ width, height }));
  }, [key, look, width, height]);
  return uri;
}

type Props = Size & {
  /** The streak's plates, one milestone's, or a day's. */
  what: Pictured;
  /** As large as it is where this was opened from: that one is shown till its own is drawn. */
  first?: Size;
  style?: StyleProp<ViewStyle>;
};

/** The bar as a picture. What it shows is said by the words beside it. */
export function BarPicture({ what, width, height, first, style }: Props) {
  const look = useBarLook();
  const key = JSON.stringify(what);
  const early = useStill(key, look, first);
  const uri = useStill(key, look, { width, height });
  // One that's drawn already is there at once: it may be what glides from one page to another. Another fades in over it.
  const [atOnce] = useState(uri);
  return (
    <View style={[{ width, height }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {(uri ?? early) && (
        <Image
          source={uri ? { uri } : null}
          placeholder={early ? { uri: early } : null}
          placeholderContentFit="contain"
          style={{ width, height }}
          transition={uri !== null && uri === atOnce ? 0 : 200}
        />
      )}
    </View>
  );
}
