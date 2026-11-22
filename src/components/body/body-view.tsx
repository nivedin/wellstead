import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useRef, useState } from 'react';
import { AppState, useWindowDimensions, type ViewStyle } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { readModel } from './body-model';
import type { BodyLook, BodyScene, BodyTint } from './body-scene';

/** A swipe across the screen turns the body this far. */
const TURN_PER_SCREEN = Math.PI * 1.4;


type Props = {
  look: BodyLook;
  muscles: BodyTint[];
  /** Turns the body to this many radians whenever it changes. */
  facing: { radians: number } | null;
  /** Where it starts, in radians. */
  startAt?: number;
  /** The muscle id tapped. 0 is nothing or not a muscle. */
  onPick: (id: number) => void;
  /** It's on screen. */
  onReady?: () => void;
  /** Told whether the back faces you, each time that changes. */
  onSide?: (back: boolean) => void;
  style: ViewStyle;
};

export function BodyView({ look, muscles, facing, startAt = 0, onPick, onReady, onSide, style }: Props) {
  const { width } = useWindowDimensions();
  const size = useRef({ width: 1, height: 1 });
  const scene = useRef<BodyScene | null>(null);
  const latest = useRef({ look, muscles });
  const side = useRef({ onSide, back: null as boolean | null });
  const reduceMotion = useReducedMotion();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    side.current.onSide = onSide;
  }, [onSide]);

  useEffect(() => {
    latest.current = { look, muscles };
    scene.current?.setLook(look, muscles);
  }, [look, muscles]);

  useEffect(() => {
    if (!facing) return;
    if (reduceMotion) scene.current?.turnNow(facing.radians);
    else scene.current?.turnTo(facing.radians);
  }, [facing, reduceMotion]);

  useEffect(() => {
    const change = AppState.addEventListener('change', (state) => {
      if (state === 'active') scene.current?.draw();
    });
    return () => {
      change.remove();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    const [{ createBodyScene }, data] = await Promise.all([import('./body-scene'), readModel()]);
    const body = createBodyScene(gl, data);
    // Android gives a new context when the app comes back from the background.
    const previous = scene.current;
    body.listen((yaw) => {
      const back = Math.cos(yaw) < 0;
      if (back === side.current.back) return;
      side.current.back = back;
      side.current.onSide?.(back);
    });
    body.turnNow(previous?.yaw() ?? startAt);
    previous?.dispose();
    scene.current = body;
    body.setLook(latest.current.look, latest.current.muscles, true);
    setReady(true);
    onReady?.();
  };

  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-10, 10],
    failOffsetY: [-14, 14],
    onUpdate: (e) => scene.current?.drag((e.changeX / width) * TURN_PER_SCREEN),
    onDeactivate: (e) => scene.current?.release(reduceMotion ? 0 : (e.velocityX / width) * TURN_PER_SCREEN),
  });

  const tap = useTapGesture({
    runOnJS: true,
    onActivate: (e) => {
      if (scene.current) onPick(scene.current.pick(e.x / size.current.width, e.y / size.current.height));
    },
  });

  const gestures = useExclusiveGestures(pan, tap);

  return (
    <GestureDetector gesture={gestures}>
      <Animated.View
        style={[style, { opacity: ready ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 200 }]}
        onLayout={(e) => {
          size.current = e.nativeEvent.layout;
        }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <GLView style={{ flex: 1 }} onContextCreate={onContextCreate} />
      </Animated.View>
    </GestureDetector>
  );
}
