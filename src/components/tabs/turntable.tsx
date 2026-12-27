import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useMemo, useRef } from 'react';
import type { ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { readTurntableModel } from '@/components/body/body-model';
import { LiveBody, LiveStage } from '@/components/body/body-view';
import { tintOf } from '@/components/one/body';
import { usePaper } from '@/components/one/paper';
import { useAccent } from '@/constants/theme';
import type { Stand } from '@/lib/tabs/stand';
import { PROFILE, WORKOUT, type View } from '@/lib/tabs/turntable';

import type { TurntableScene } from './turntable-scene';

/** Where it turns from as it's first seen. */
const ARRIVES = (-68 * Math.PI) / 180;

const through = (view: View) => async () => {
  const [{ createTurntable }, data] = await Promise.all([import('./turntable-scene'), readTurntableModel()]);
  return (gl: ExpoWebGLRenderingContext) => createTurntable(gl, data, view);
};
const onProfile = through(PROFILE);
const onWorkout = through(WORKOUT);

function useLook() {
  const { dark } = usePaper();
  const accent = useAccent();
  return useMemo(() => ({ dark, tint: tintOf(accent) }), [dark, accent]);
}

type Props = {
  /** How lit each muscle is, as `bodyMuscles` lists them. */
  glows: number[];
  facing: { radians: number } | null;
  onPick: (id: number) => void;
  onTurn: () => void;
  style: ViewStyle;
};

/** The body on its turntable. A swipe turns it, and a tap finds the muscle that's there. */
export const Turntable = ({ glows, ...props }: Props) => (
  <LiveBody load={onProfile} look={useLook()} muscles={glows} arriveFrom={ARRIVES} {...props} />
);

/** The body closer up, standing for a workout: it turns to what that trains, and the camera goes there. */
export function Standing({ stand, onOpen }: { stand: Stand; onOpen: (scene: TurntableScene) => void }) {
  const look = useLook();
  const still = useReducedMotion();
  const scene = useRef<TurntableScene | null>(null);
  const { facing, framing, glow } = stand;
  const turned = useMemo(() => ({ radians: facing }), [facing]);
  useEffect(() => {
    scene.current?.frame(framing, still);
  }, [framing, still]);
  return (
    <LiveStage
      load={onWorkout}
      look={look}
      muscles={glow}
      facing={turned}
      as={JSON.stringify([facing, framing])}
      onOpen={(body) => {
        body.turnNow(facing);
        body.frame(framing, true);
        scene.current = body;
        onOpen(body);
      }}
    />
  );
}
