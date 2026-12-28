import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { PixelRatio, View, type StyleProp, type ViewStyle } from 'react-native';

import { stillsOf } from '@/components/body/stills';
import { accents, type AccentId } from '@/constants/accents';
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
  behind: accents[accent].dark,
});

/** The bar beside a row's words. A short streak's plate fills the height, so a row is at least as tall. */
export const ROW_BAR = { width: 148, height: 112 };

type Props = {
  /** The streak's plates, one milestone's, or a day's. */
  what: Pictured;
  width: number;
  height: number;
  style?: StyleProp<ViewStyle>;
};

/** The bar as a picture. What it shows is said by the words beside it. */
export function BarPicture({ what, width, height, style }: Props) {
  const look = useBarLook();
  const [uri, setUri] = useState<string | null>(null);
  const key = JSON.stringify(what);

  useEffect(() => {
    let current = true;
    barStill(JSON.parse(key), look, PixelRatio.getPixelSizeForLayoutSize(width), PixelRatio.getPixelSizeForLayoutSize(height))
      .then((made) => current && setUri(made))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [key, look, width, height]);

  return (
    <View style={[{ width, height }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {uri && <Image source={{ uri }} style={{ width, height }} transition={200} />}
    </View>
  );
}
