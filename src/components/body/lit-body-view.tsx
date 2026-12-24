import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { PixelRatio, useColorScheme, View, type ViewStyle } from 'react-native';

import { useColors } from '@/constants/theme';
import type { LitWork } from '@/lib/lit-work';

import { litStill } from './body-stills';

type Props = { work: LitWork; width: number; height: number; style?: ViewStyle };

/** The body by one lamp, the muscles `work` trained lit from within, standing so they face you. */
export function LitBody({ work, width, height, style }: Props) {
  const { gradient, accentFill } = useColors();
  const dark = useColorScheme() === 'dark';
  const [uri, setUri] = useState<string | null>(null);
  const key = JSON.stringify(work);

  useEffect(() => {
    const { heats, back, whole }: LitWork = JSON.parse(key);
    let current = true;
    litStill(
      { dark, accent: accentFill, gradient },
      heats,
      { back, whole },
      PixelRatio.getPixelSizeForLayoutSize(width),
      PixelRatio.getPixelSizeForLayoutSize(height),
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
