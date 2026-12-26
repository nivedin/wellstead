import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { useMemo } from 'react';
import type { ViewStyle } from 'react-native';

import { readTurntableModel } from '@/components/body/body-model';
import { LiveBody } from '@/components/body/body-view';
import { tintOf } from '@/components/one/body';
import { usePaper } from '@/components/one/paper';
import { useAccent } from '@/constants/theme';

/** Where it turns from as it's first seen. */
const ARRIVES = (-68 * Math.PI) / 180;

const load = async () => {
  const [{ createTurntable }, data] = await Promise.all([import('./turntable-scene'), readTurntableModel()]);
  return (gl: ExpoWebGLRenderingContext) => createTurntable(gl, data);
};

type Props = {
  /** How lit each muscle is, as `bodyMuscles` lists them. */
  glows: number[];
  facing: { radians: number } | null;
  onPick: (id: number) => void;
  onTurn: () => void;
  style: ViewStyle;
};

/** The body on its turntable. A swipe turns it, and a tap finds the muscle that's there. */
export function Turntable({ glows, ...props }: Props) {
  const { dark } = usePaper();
  const accent = useAccent();
  const look = useMemo(() => ({ dark, tint: tintOf(accent) }), [dark, accent]);
  return <LiveBody load={load} look={look} muscles={glows} arriveFrom={ARRIVES} {...props} />;
}
