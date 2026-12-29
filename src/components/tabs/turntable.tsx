import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, useExclusiveGestures, useTapGesture } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';

import { readTurntableModel } from '@/components/body/body-model';
import { LiveBody, LiveStage, TAP } from '@/components/body/body-view';
import { usePaper } from '@/components/one/paper';
import { useAccent } from '@/constants/theme';
import { tintOf } from '@/lib/one/recolor';
import type { Stand } from '@/lib/tabs/stand';
import { ALL, PAST, PROFILE, WHOLE, WORKOUT, type Framing, type View as Seen } from '@/lib/tabs/turntable';
import { useNear } from '@/lib/use-near';
import { useTurning } from '@/lib/use-turning';

import type { TurntableScene } from './turntable-scene';

/** Where it turns from as it's first seen. */
export const ARRIVES = (-68 * Math.PI) / 180;

const through = (view: Seen) => async () => {
  const [{ createTurntable }, data] = await Promise.all([import('./turntable-scene'), readTurntableModel()]);
  return (gl: ExpoWebGLRenderingContext) => createTurntable(gl, data, view);
};
const onProfile = through(PROFILE);
const onWorkout = through(WORKOUT);
const views = { past: { load: through(PAST), box: PAST }, whole: { load: through(WHOLE), box: WHOLE } };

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
  /** Where it turns from as it's first seen, if it does. */
  arriveFrom?: number;
  onReady?: () => void;
  style: ViewStyle;
};

/** The body on its turntable. A swipe turns it, and a tap finds the muscle that's there. */
export const Turntable = ({ glows, ...props }: Props) => (
  <LiveBody load={onProfile} look={useLook()} muscles={glows} {...props} />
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

/** How far round it is as it's first seen, where it comes round to what's worked. */
const TURNS_IN = 0.7;

type WorkedProps = {
  /** Close up, or all of it. */
  as: keyof typeof views;
  /** How lit each muscle is, as `bodyMuscles` lists them. */
  glow: number[];
  /** It turns there with each new one, however a finger has left it. */
  facing: { radians: number };
  framing?: Framing;
  /** It comes round to there as it's first seen. */
  arrives?: boolean;
  /** Told whether its back faces you, each time that changes. */
  onSide?: (back: boolean) => void;
  onTap?: () => void;
  /** It's drawn. */
  onReady?: () => void;
  /** Told the muscle that's tapped, as `bodyMuscles` lists them from 1: 0 is none. Only where the camera stays. */
  onPick?: (muscle: number) => void;
  /** What it shows, aloud. */
  label: string;
  style?: StyleProp<ViewStyle>;
};

/** The body for what's been done, that lit on it. A finger along it turns it. */
export function Worked({
  as,
  glow,
  facing,
  framing = ALL,
  arrives = false,
  onSide,
  onTap,
  onReady,
  onPick,
  label,
  style,
}: WorkedProps) {
  const look = useLook();
  const still = useReducedMotion();
  const scene = useRef<TurntableScene | null>(null);
  const { load, box } = views[as];
  const size = useRef(box as { width: number; height: number });
  const [came, setCame] = useState(!arrives || still);
  // iOS keeps what a page is drawn on for as long as the page: one a few behind the one in front lets go of it.
  const near = useNear(useIsFocused()) || process.env.EXPO_OS === 'android';
  const turn = useTurning(() => scene.current);
  const tap = useTapGesture({
    runOnJS: true,
    // A finger that moves is on its way to scroll the page.
    maxDistance: TAP,
    enabled: !!(onTap || onPick),
    onActivate: (e) => {
      onTap?.();
      if (onPick && scene.current) onPick(scene.current.pick(e.x / size.current.width, e.y / size.current.height));
    },
  });
  const gestures = useExclusiveGestures(turn, tap);
  useEffect(() => {
    scene.current?.frame(framing, still);
  }, [framing, still]);
  return (
    <GestureDetector gesture={gestures}>
      <View
        accessible
        accessibilityRole={onTap ? 'button' : 'image'}
        accessibilityLabel={label}
        accessibilityActions={onTap && [{ name: 'activate' }]}
        onAccessibilityAction={onTap}
        onLayout={(e) => (size.current = e.nativeEvent.layout)}
        style={[{ width: box.width, height: box.height, alignSelf: 'center' }, style]}>
        {near && (
          <LiveStage
            load={load}
            look={look}
            muscles={glow}
            facing={facing}
            startAt={facing.radians - (came ? 0 : TURNS_IN)}
            as={JSON.stringify([facing.radians, framing])}
            onSide={onSide}
            onReady={() => {
              // Once: it's drawn anew when its page has been away.
              if (!came) scene.current?.turnTo(facing.radians);
              setCame(true);
              onReady?.();
            }}
            onOpen={(body) => {
              body.frame(framing, true);
              scene.current = body;
            }}
          />
        )}
      </View>
    </GestureDetector>
  );
}
