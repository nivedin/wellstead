import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { PixelRatio, useColorScheme, View, type ViewStyle } from 'react-native';

import { useColors } from '@/constants/theme';
import type { LitWork } from '@/lib/lit-work';

import { litStill } from './body-stills';

/** Drawn larger than the screen's pixels and scaled down, which smooths the edges. */
const SUPERSAMPLE = 1.5;
/** The widest or tallest a picture is drawn, which every phone's graphics can hold. */
const LARGEST = 2048;

type Props = { work: LitWork; width: number; height: number; style?: ViewStyle };

/** The body by one lamp, the muscles `work` trained lit from within, standing so they face you. */
export function LitBody({ work, width, height, style }: Props) {
  const { gradient, accentFill } = useColors();
  const dark = useColorScheme() === 'dark';
  const [uri, setUri] = useState<string | null>(null);
  const key = JSON.stringify(work);

  useEffect(() => {
    const { heats, back, whole }: LitWork = JSON.parse(key);
    const scale = Math.min(PixelRatio.get() * SUPERSAMPLE, LARGEST / Math.max(width, height));
    let current = true;
    litStill(
      { dark, accent: accentFill, gradient },
      heats,
      { back, whole },
      Math.round(width * scale),
      Math.round(height * scale),
    )
      .then((made) => current && setUri(made))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [key, dark, accentFill, gradient, width, height]);

  return (
    <View style={[{ width, height }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {uri && <Image source={{ uri }} style={{ width, height }} transition={200} />}
    </View>
  );
}
