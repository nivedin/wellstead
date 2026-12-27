import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { isThere, whileThere } from '@/lib/gl';
import { inFront } from '@/lib/in-front';

import { readModel } from './body-model';
import type { BodyLook, BodyTint } from './body-scene';
import { useStandIn } from './stand-in';

/** A swipe across the screen turns the body this far. */
const TURN_PER_SCREEN = Math.PI * 1.4;

/** What a body on screen is drawn by: angles are in radians, and a point is from 0 to 1 across the view. */
export type LiveScene<Look, Muscles> = {
  /** Sets how it looks, fading to it unless `atOnce`. */
  setLook: (look: Look, muscles: Muscles, atOnce?: boolean) => void;
  drag: (radians: number) => void;
  release: (radiansPerSecond: number) => void;
  /** Turns the short way round to there. */
  turnTo: (radians: number) => void;
  turnNow: (radians: number) => void;
  /** Turns to face you from there, once, as it's first seen. */
  arrive?: (from: number) => void;
  yaw: () => number;
  /** Told the turn each time the body is drawn, and whether it's on the move. */
  listen: (to: ((yaw: number, moving?: boolean) => void) | null) => void;
  /** The muscle id at a point. 0 is nothing or not a muscle. */
  pick: (x: number, y: number) => number;
  draw: () => void;
  /** A picture of it as it stands, as a file's address; nothing once what it's drawn on is gone. */
  still?: () => Promise<string | null>;
  /** Lets go of what it keeps on the graphics chip while its page is away, and `wake` draws it again. */
  rest?: () => void;
  wake?: () => void;
  dispose: () => void;
};

type StageProps<Look, Muscles, Scene extends LiveScene<Look, Muscles>> = {
  /** Reads what it's made of, and hands back what draws it. */
  load: () => Promise<(gl: ExpoWebGLRenderingContext) => Scene>;
  look: Look;
  muscles: Muscles;
  /** Turns the body to this many radians whenever it changes. */
  facing: { radians: number } | null;
  /** Where it starts, in radians. */
  startAt?: number;
  /** It turns to face you from here when it's first seen. */
  arriveFrom?: number;
  /** Told of what draws it just before that first does: on Android each time its page is back. */
  onOpen?: (scene: Scene) => void;
  /** Whatever else a picture of it shows: one taken before that changed isn't of it any more. */
  as?: string;
  /** It's on screen. */
  onReady?: () => void;
  /** Told whether the back faces you, each time that changes. */
  onSide?: (back: boolean) => void;
};

type LiveProps<Look, Muscles> = Omit<StageProps<Look, Muscles, LiveScene<Look, Muscles>>, 'onOpen' | 'as'> & {
  /** The muscle id tapped. 0 is nothing or not a muscle. */
  onPick: (id: number) => void;
  /** A finger starts to turn it. */
  onTurn?: () => void;
  style: ViewStyle;
};

/** Once what's asked for in the next frame is drawn. */
const drawn = (gl: ExpoWebGLRenderingContext) =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      isThere(gl);
      resolve();
    });
  });

const loadBody = async () => {
  const [{ createBodyScene }, data] = await Promise.all([import('./body-scene'), readModel()]);
  return (gl: ExpoWebGLRenderingContext) => createBodyScene(gl, data);
};

export const BodyView = (props: Omit<LiveProps<BodyLook, BodyTint[]>, 'load'>) => <LiveBody load={loadBody} {...props} />;

/** A body drawn as it's turned, over all of what it's in. What a finger does to it is up to that. */
export function LiveStage<Look, Muscles, Scene extends LiveScene<Look, Muscles>>({
  load,
  look,
  muscles,
  facing,
  startAt = 0,
  arriveFrom,
  onOpen,
  as = '',
  onReady,
  onSide,
}: StageProps<Look, Muscles, Scene>) {
  const scene = useRef<Scene | null>(null);
  const gone = useRef(false);
  const latest = useRef({ look, muscles });
  const tell = useRef({ onOpen, onReady, onSide });
  const back = useRef<boolean | null>(null);
  const reduceMotion = useReducedMotion();
  const [ready, setReady] = useState(false);
  const drawnOn = useRef<ExpoWebGLRenderingContext | null>(null);
  const standIn = useStandIn(JSON.stringify([look, muscles]) + as, () => drawnOn.current !== null && isThere(drawnOn.current));

  useEffect(() => {
    tell.current = { onOpen, onReady, onSide };
  }, [onOpen, onReady, onSide]);

  useEffect(() => {
    latest.current = { look, muscles };
    scene.current?.setLook(look, muscles);
  }, [look, muscles]);

  useEffect(() => {
    if (!facing) return;
    if (reduceMotion) scene.current?.turnNow(facing.radians);
    else scene.current?.turnTo(facing.radians);
  }, [facing, reduceMotion]);

  // On Android what it's drawn on goes with the page, and not every phone clears up after that by itself.
  const focused = useIsFocused();
  useEffect(() => {
    if (process.env.EXPO_OS !== 'android') return;
    if (focused) scene.current?.wake?.();
    else scene.current?.rest?.();
  }, [focused]);

  useEffect(() => {
    gone.current = false;
    const change = AppState.addEventListener('change', (state) => {
      if (state === 'active') scene.current?.draw();
    });
    return () => {
      gone.current = true;
      change.remove();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    // On Android the page has been out of sight, and there's nothing on it yet: the body comes in again.
    if (scene.current) setReady(false);
    const open = await load();
    await inFront();
    // The page can have closed meanwhile, and what it's drawn on with it.
    if (gone.current || !isThere(gl)) return;
    const body = whileThere(gl, () => open(gl));
    if (!body) return;
    // The one before has no name here: what listens to this one would keep it for good, and so every one there's been.
    const turned = scene.current?.yaw();
    scene.current?.dispose();
    body.listen((yaw, moving = false) => {
      if (body.still) standIn.moved(moving, body.still);
      const away = Math.cos(yaw) < 0;
      if (away === back.current) return;
      back.current = away;
      tell.current.onSide?.(away);
    });
    if (turned === undefined && arriveFrom !== undefined && !reduceMotion) body.arrive?.(arriveFrom);
    else body.turnNow(turned ?? startAt);
    tell.current.onOpen?.(body);
    scene.current = body;
    drawnOn.current = gl;
    body.setLook(latest.current.look, latest.current.muscles, true);
    // The first time takes longest, as all it's drawn with is made then. It's seen once that's done.
    if (process.env.EXPO_OS === 'android') await drawn(gl);
    if (gone.current || scene.current !== body) return;
    setReady(true);
    standIn.drawn();
    tell.current.onReady?.();
  };

  return (
    <>
      {standIn.uri !== null && (
        <Image source={standIn.uri} cachePolicy="memory" style={[StyleSheet.absoluteFill, { opacity: standIn.shown ? 1 : 0 }]} />
      )}
      <Animated.View
        style={[
          styles.live,
          { opacity: ready || standIn.shown ? 1 : 0, transitionProperty: 'opacity', transitionDuration: ready ? 200 : 0 },
        ]}>
        <GLView style={styles.live} onContextCreate={onContextCreate} />
      </Animated.View>
    </>
  );
}

/** A body a swipe turns, and a tap finds a muscle on. */
export function LiveBody<Look, Muscles>({ onPick, onTurn, style, ...stage }: LiveProps<Look, Muscles>) {
  const { width } = useWindowDimensions();
  const size = useRef({ width: 1, height: 1 });
  const scene = useRef<LiveScene<Look, Muscles> | null>(null);
  const reduceMotion = useReducedMotion();

  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-10, 10],
    failOffsetY: [-14, 14],
    onActivate: onTurn,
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
      <View
        style={style}
        onLayout={(e) => {
          size.current = e.nativeEvent.layout;
        }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <LiveStage onOpen={(body) => (scene.current = body)} {...stage} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ live: { flex: 1 } });
