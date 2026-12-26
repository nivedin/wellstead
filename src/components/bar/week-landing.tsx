import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useRef, useState } from 'react';
import { AppState, useColorScheme, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { hex } from '@/constants/theme';
import { whileThere } from '@/lib/gl';

import { useBarLook } from './bar-picture';
import type { Landing } from './bar-scene';

type Props = {
  /** The streak, this week counted. */
  weeks: number;
  /** The workouts this week took. */
  parts: number;
  /** The plate is on. */
  onLand: () => void;
  style?: StyleProp<ViewStyle>;
};

/** The last part of the week's plate slides onto the bar, and the plate is whole. With Reduce Motion it's there already. */
export function WeekLanding({ weeks, parts, onLand, style }: Props) {
  const look = useBarLook();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const still = useReducedMotion();
  const landing = useRef<Landing | null>(null);
  const landed = useRef(false);
  const gone = useRef(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    gone.current = false;
    const change = AppState.addEventListener('change', (state) => {
      if (state === 'active') landing.current?.redraw();
    });
    return () => {
      gone.current = true;
      change.remove();
      landing.current?.dispose();
      landing.current = null;
    };
  }, []);

  const land = () => {
    // Once, though Android gives a new context when the app comes back from the background.
    if (landed.current) return;
    landed.current = true;
    onLand();
  };

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    const { createLanding } = await import('./bar-scene');
    if (gone.current) return;
    landing.current?.dispose();
    landing.current =
      whileThere(gl, () =>
        createLanding(gl, {
          weeks,
          parts,
          look,
          background: hex[scheme].background,
          still: still || landed.current,
          onLand: land,
        }),
      ) ?? null;
    if (landing.current) setReady(true);
  };

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[style, { opacity: ready ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 200 }]}>
      <GLView style={{ flex: 1 }} onContextCreate={onContextCreate} />
    </Animated.View>
  );
}
