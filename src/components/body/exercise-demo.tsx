import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { radius, useColors } from '@/constants/theme';
import type { Clip } from '@/lib/motion/clips';
import { bodyMuscles, type WorkedMuscle } from '@/lib/muscle-progress';

import { useBodyLook } from './body-look';
import { readModel } from './body-model';
import type { ClipScene } from './clip-scene';

/** Points kept clear round the picture: above it, at its sides, and below for the controls. */
const CLEAR_TOP = 12;
const CLEAR_SIDE = 12;
/** The controls' 44-point row, 12 from the bottom, and a gap above it. */
const CLEAR_BOTTOM = 12 + 44 + 8;

/** A swipe across the screen turns the lift this far, as the turnable body does. */
const TURN_PER_SCREEN = Math.PI * 1.4;

/** With Reduce Motion, how long each end of the rep holds before fading to the other. */
const HOLD_MS = 2600;
const FADE_MS = 260;

type Props = {
  clip: Clip;
  worked: WorkedMuscle[];
  height: number;
  /** On screen and in front: it plays only then. */
  active: boolean;
  /** Said by VoiceOver and TalkBack: "Bench press, one rep, looping". */
  label: string;
};

/** One rep of the exercise on our body, looping, lit where it works, with its views, pause and half speed. */
export function ExerciseDemo({ clip, worked, height, active, label }: Props) {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  const look = useBodyLook();
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const scene = useRef<ClipScene | null>(null);
  // Counts the scenes made: Android makes a new GL context, and so a new scene, after the app's been in
  // the background, and every setting goes again onto the new one.
  const [made, setMade] = useState(0);
  const ready = made > 0;
  const gone = useRef(false);
  // A hold, such as a plank, has nothing to play or slow.
  const moves = clip.poses.length > 1;
  const [paused, setPaused] = useState(false);
  const [slow, setSlow] = useState(false);
  // Null once a finger has turned it away from every view.
  const [view, setView] = useState<string | null>(clip.views[0].id);
  const [inFront, setInFront] = useState(AppState.currentState === 'active');
  const [end, setEnd] = useState(false);
  const [dimmed, setDimmed] = useState(false);

  const tints = useMemo(() => {
    const most = worked[0]?.sets ?? 1;
    return bodyMuscles.map((muscle) => ({
      heat: (worked.find((w) => w.muscle === muscle)?.sets ?? 0) / most,
      faded: false,
    }));
  }, [worked]);
  const latest = useRef({ look, tints });
  // The picture is the screen's width and `height` tall.
  const band = { top: CLEAR_TOP / height, bottom: CLEAR_BOTTOM / height, side: CLEAR_SIDE / width };

  const running = active && inFront && !paused;
  // Dimmed only mid-fade: stopping between the two halves of a fade mustn't leave the picture hidden.
  const faded = dimmed && running && reduceMotion && moves;

  useEffect(() => {
    latest.current = { look, tints };
    scene.current?.setLook(look, tints);
  }, [look, tints]);

  // Starts reading the body and the clips while the view makes its GL context.
  useEffect(() => {
    readModel();
    import('./clip-scene');
  }, []);

  useEffect(() => {
    gone.current = false;
    const change = AppState.addEventListener('change', (state) => setInFront(state === 'active'));
    return () => {
      gone.current = true;
      change.remove();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.setSpeed(slow ? 0.5 : 1);
  }, [slow, made]);

  useEffect(() => {
    if (view) scene.current?.setView(view, reduceMotion);
  }, [view, reduceMotion, made]);

  // Sideways turns it; up and down is left to the page, which scrolls.
  const turn = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-10, 10],
    failOffsetY: [-14, 14],
    // The screen's left edge is the swipe back to the page before.
    hitSlop: { left: -24 },
    onActivate: () => setView(null),
    onUpdate: (e) => scene.current?.drag((e.changeX / width) * TURN_PER_SCREEN),
    onDeactivate: (e) => scene.current?.release(reduceMotion ? 0 : (e.velocityX / width) * TURN_PER_SCREEN),
  });

  // Plays, or with Reduce Motion fades between the two ends of the rep.
  useEffect(() => {
    if (!ready) return;
    if (!reduceMotion || !moves) {
      scene.current?.hold(moves ? null : 'start');
      scene.current?.play(running && moves);
      return;
    }
    scene.current?.play(false);
    scene.current?.hold(end ? 'end' : 'start');
    if (!running) return;
    let fade: ReturnType<typeof setTimeout> | undefined;
    const hold = setTimeout(() => {
      setDimmed(true);
      fade = setTimeout(() => {
        setEnd((e) => !e);
        setDimmed(false);
      }, FADE_MS);
    }, HOLD_MS);
    return () => {
      clearTimeout(hold);
      clearTimeout(fade);
    };
  }, [made, ready, moves, running, reduceMotion, end]);

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    try {
      const [{ createClipScene }, data] = await Promise.all([import('./clip-scene'), readModel()]);
      // Left before it loaded: nothing to show it on.
      if (gone.current) return;
      const next = createClipScene(gl, data, clip, band);
      scene.current?.dispose();
      scene.current = next;
      next.setLook(latest.current.look, latest.current.tints, true);
      next.setView(view ?? clip.views[0].id, true);
      setMade((n) => n + 1);
    } catch {
      // No model, no clip: the page goes on without its picture.
    }
  };

  const glass = dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.06)';
  const chosen = dark ? 'rgba(255, 255, 255, 0.22)' : c.surface;

  return (
    <View style={{ height }}>
      <GestureDetector gesture={turn}>
        <Animated.View
          accessible
          accessibilityRole="image"
          accessibilityLabel={label}
          style={[
            StyleSheet.absoluteFill,
            { opacity: ready && !faded ? 1 : 0, transitionProperty: 'opacity', transitionDuration: FADE_MS },
          ]}>
          <GLView style={{ flex: 1 }} onContextCreate={onContextCreate} />
        </Animated.View>
      </GestureDetector>
      <View style={styles.controls}>
        {moves && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={paused ? 'Play' : 'Pause'}
            onPress={() => {
              Haptics.selectionAsync();
              setPaused(!paused);
            }}
            style={[styles.round, { backgroundColor: glass }]}>
            <Icon
              ios={paused ? 'play.fill' : 'pause.fill'}
              android={paused ? 'play_arrow' : 'pause'}
              size={16}
              color={c.text}
            />
          </Pressable>
        )}
        <View accessibilityRole="radiogroup" style={[styles.views, { backgroundColor: glass }]}>
          {clip.views.map((v) => {
            const on = v.id === view;
            return (
              <Pressable
                key={v.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  Haptics.selectionAsync();
                  setView(v.id);
                }}
                style={[styles.view, on && { backgroundColor: chosen }]}>
                <Text style={[styles.viewText, { color: on ? c.text : c.textSecondary }]}>{v.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {moves && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Half Speed"
            accessibilityState={{ selected: slow }}
            onPress={() => {
              Haptics.selectionAsync();
              setSlow(!slow);
            }}
            style={[styles.slow, { backgroundColor: slow ? c.text : glass }]}>
            <Text style={[styles.slowText, { color: slow ? c.background : c.text }]}>½×</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  controls: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  views: { flex: 1, height: 36, padding: 2, borderRadius: 18, flexDirection: 'row' },
  view: { flex: 1, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  viewText: { fontSize: 13, fontWeight: '600' },
  slow: { width: 56, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  slowText: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
