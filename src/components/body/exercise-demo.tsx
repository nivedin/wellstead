import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { radius, useColors } from '@/constants/theme';
import type { Clip } from '@/lib/motion/clips';
import { bodyMuscles, type WorkedMuscle } from '@/lib/muscle-progress';

import { useBodyLook } from './body-look';
import { readModel } from './body-model';
import type { ClipScene } from './clip-scene';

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
  const reduceMotion = useReducedMotion();
  const scene = useRef<ClipScene | null>(null);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [slow, setSlow] = useState(false);
  const [view, setView] = useState(clip.views[0].id);
  const [inFront, setInFront] = useState(AppState.currentState === 'active');
  const [end, setEnd] = useState(false);
  const [dimmed, setDimmed] = useState(false);

  const tints = useMemo(() => {
    const most = worked[0]?.sets ?? 1;
    return bodyMuscles.map((muscle) => ({ heat: (worked.find((w) => w.muscle === muscle)?.sets ?? 0) / most, faded: false }));
  }, [worked]);
  const latest = useRef({ look, tints });

  const running = active && inFront && !paused;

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
    const change = AppState.addEventListener('change', (state) => setInFront(state === 'active'));
    return () => {
      change.remove();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.setSpeed(slow ? 0.5 : 1);
  }, [slow, ready]);

  useEffect(() => {
    scene.current?.setView(view, reduceMotion);
  }, [view, reduceMotion, ready]);

  // Plays, or with Reduce Motion fades between the two ends of the rep.
  useEffect(() => {
    if (!ready) return;
    if (!reduceMotion) {
      scene.current?.hold(null);
      scene.current?.play(running);
      return;
    }
    scene.current?.play(false);
    scene.current?.hold(end ? 'end' : 'start');
    if (!running) return;
    const timer = setTimeout(() => {
      setDimmed(true);
      setTimeout(() => {
        setEnd((e) => !e);
        setDimmed(false);
      }, FADE_MS);
    }, HOLD_MS);
    return () => clearTimeout(timer);
  }, [ready, running, reduceMotion, end]);

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    const [{ createClipScene }, data] = await Promise.all([import('./clip-scene'), readModel()]);
    const made = createClipScene(gl, data, clip);
    scene.current?.dispose();
    scene.current = made;
    made.setLook(latest.current.look, latest.current.tints, true);
    made.setView(view, true);
    setReady(true);
  };

  const glass = dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.06)';
  const chosen = dark ? 'rgba(255, 255, 255, 0.22)' : c.surface;

  return (
    <View style={{ height }}>
      <Animated.View
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        style={[
          StyleSheet.absoluteFill,
          { opacity: ready && !dimmed ? 1 : 0, transitionProperty: 'opacity', transitionDuration: FADE_MS },
        ]}>
        <GLView style={{ flex: 1 }} onContextCreate={onContextCreate} />
      </Animated.View>
      <View style={styles.controls}>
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
