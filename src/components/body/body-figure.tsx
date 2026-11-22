import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { PixelRatio, View, type ViewStyle } from 'react-native';

import { bodyMuscles, facingWorked, type WorkedMuscle } from '@/lib/muscle-progress';

import { useBodyLook } from './body-look';
import type { BodyLook } from './body-scene';
import { bodyStill } from './body-stills';

/** Drawn at twice the screen's pixels and scaled down, which smooths the edges. */
const SUPERSAMPLE = 2;

type Props = {
  worked: WorkedMuscle[];
  width: number;
  height: number;
  /** The page's when left out. */
  look?: BodyLook;
  style?: ViewStyle;
};

/** A small still of the body, facing the side `worked` trains, its muscles in the accent by share. */
export function BodyFigure({ worked, width, height, look: given, style }: Props) {
  const pageLook = useBodyLook();
  const look = given ?? pageLook;
  const [uri, setUri] = useState<string | null>(null);
  const key = JSON.stringify(worked);

  useEffect(() => {
    const shares: WorkedMuscle[] = JSON.parse(key);
    const most = shares[0]?.sets ?? 1;
    const muscles = bodyMuscles.map((muscle) => ({
      heat: (shares.find((w) => w.muscle === muscle)?.sets ?? 0) / most,
      faded: false,
    }));
    const scale = PixelRatio.get() * SUPERSAMPLE;
    let current = true;
    bodyStill(look, muscles, facingWorked(shares), Math.round(width * scale), Math.round(height * scale))
      .then((made) => current && setUri(made))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [key, look, width, height]);

  return (
    <View style={[{ width, height }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {uri && <Image source={{ uri }} style={{ width, height }} transition={150} />}
    </View>
  );
}
