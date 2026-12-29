import { Canvas, Group, LinearGradient, Rect, vec } from '@shopify/react-native-skia';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  LayoutAnimationConfig,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';

import { useDurationSheet } from '@/components/duration-sheet';
import { Glides, useGliding } from '@/components/glide/glide';
import { HeartGlyph, HeartLine } from '@/components/heart-line';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { SavedInput } from '@/components/saved-input';
import { VoiceButton } from '@/components/voice-button';
import { useColors } from '@/constants/theme';
import type { Settings } from '@/db/settings';
import { useDb } from '@/db/use-db';
import { updateWorkout, type WorkoutDetail } from '@/db/workouts';
import { heartScale, LIVE_GAP, type HeartSample } from '@/lib/heart';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';
import { facingWorked, workedMuscles, type WorkedMuscle } from '@/lib/muscle-progress';
import { glowOf } from '@/lib/one/scenes';
import { FIGURE } from '@/lib/table/lifter';
import type { Frame } from '@/lib/table/place';
import { completedVolume } from '@/lib/training';
import { formatDuration, toDisplayWeight } from '@/lib/units';
import { useLiveHeart } from '@/lib/use-live-heart';
import { useNow } from '@/lib/use-now';
import { setVoicePause, type VoicePause } from '@/lib/voice-state';
import { HEART_WINDOW } from '@/lib/watch-sync';

import { Standing } from './lifter';

type Props = {
  frame: Frame;
  workout: WorkoutDetail;
  settings: Settings;
  live: boolean;
  /** The set in hand. */
  inHand: string | null;
  voicePause: VoicePause | null;
  onClose: () => void;
  onTimer: () => void;
  onFinish: () => void;
};

/** Over the table: the workout's name and what's done with all of it, how it's going, and a mark for every set. */
export function Head({ frame, workout, settings, live, inHand, voicePause, onClose, onTimer, onFinish }: Props) {
  const paper = usePaper();
  const android = process.env.EXPO_OS === 'android';
  return (
    <View style={[styles.head, { height: frame.list, backgroundColor: paper.page }]}>
      <View style={[styles.bar, { top: frame.head }]}>
        {live ? (
          <Glides as="out">
            <Tool label="Minimize" onPress={onClose}>
              <Icon ios="chevron.down" android="keyboard_arrow_down" size={android ? 28 : 21} weight="semibold" color={paper.ink} />
            </Tool>
          </Glides>
        ) : android ? (
          <Tool label="Back" onPress={onClose}>
            <Icon ios="chevron.left" android="arrow_back" size={24} color={paper.ink} />
          </Tool>
        ) : (
          <View style={styles.edge} />
        )}
        <Name workout={workout} />
        {live && settings.voice_logging && (
          <VoiceButton
            paused={voicePause != null}
            onPress={() => setVoicePause(workout.id, voicePause ? null : 'manual')}
          />
        )}
        {live && (
          <Tool label="Rest Timer" onPress={onTimer}>
            <View style={styles.tool}>
              <Icon ios="timer" android="timer" size={23} color={paper.ink} />
            </View>
          </Tool>
        )}
        {(live || !android) && <Finish title={live ? 'Finish' : 'Done'} onPress={live ? onFinish : onClose} />}
      </View>
      <Vitals frame={frame} workout={workout} settings={settings} live={live} />
      {live && <Marks frame={frame} workout={workout} inHand={inHand} />}
    </View>
  );
}

function Tool({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.5 : 1 }]}>
      {children}
    </Pressable>
  );
}

function Finish({ title, onPress }: { title: string; onPress: () => void }) {
  const paper = usePaper();
  return (
    <PressScale
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 10 }}
      onPress={onPress}
      style={[styles.finish, { backgroundColor: paper.quiet }]}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.finishText, { color: paper.ink }]}>
        {title}
      </Text>
    </PressScale>
  );
}

/** The workout's name on one line, and the whole of it to edit once tapped. */
function Name({ workout }: { workout: WorkoutDetail }) {
  const db = useDb();
  const c = useColors();
  const paper = usePaper();
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <SavedInput
        value={workout.name}
        required
        autoFocus
        onSave={(name) => updateWorkout(db, workout.id, { name })}
        onBlur={() => setEditing(false)}
        accessibilityLabel="Workout name"
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        selectionColor={c.accent}
        style={[styles.name, styles.nameText, process.env.EXPO_OS === 'ios' && styles.typed, { color: paper.ink }]}
      />
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Workout name"
      accessibilityValue={{ text: workout.name }}
      onPress={() => setEditing(true)}
      style={({ pressed }) => [styles.name, { opacity: pressed ? 0.6 : 1 }]}>
      <Glides as="name">
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.nameText, { color: paper.ink }]}>
          {workout.name}
        </Text>
      </Glides>
    </Pressable>
  );
}

// ---- How it's going

type VitalsProps = Pick<Props, 'frame' | 'workout' | 'settings' | 'live'>;

/**
 * The clock, what's been lifted and how many sets are done; and the heart rate a watch is measuring or, without one,
 * the body with the muscles this workout trains lit. A finished workout's time opens its duration, to put right one
 * that was left running.
 */
function Vitals({ frame, workout, settings, live }: VitalsProps) {
  // On its way to another page it's drawn there, and stands still here till that has it.
  const gliding = useGliding();
  const now = useNow(live && !gliding);
  const focused = useIsFocused();
  const heart = useLiveHeart(workout.id, live && focused);
  const duration = useDurationSheet(workout);
  const sets = workout.exercises.flatMap((e) => e.sets);
  const done = sets.filter((s) => s.completed_at != null).length;
  const time = formatDuration(((workout.ended_at ?? now) - workout.started_at) / 1000);
  const volume = Math.round(toDisplayWeight(completedVolume(sets), settings.unit));
  // Every working set, done or not: what the whole workout trains.
  const worked = workedMuscles(
    workout.exercises.map((e) => ({
      name: e.exercise.name,
      muscle: e.exercise.muscle,
      sets: e.sets.filter((s) => s.tag !== 'warmup').length,
    })),
  );
  const wide = (width: number) => ({ width: width * frame.k });
  return (
    <View style={[styles.vitals, { top: frame.strip }]}>
      {live ? (
        <Vital value={time} label="Time" as="clock" style={wide(82)} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Duration, ${time}`}
          hitSlop={8}
          onPress={duration.open}
          style={({ pressed }) => [wide(82), { opacity: pressed ? 0.6 : 1 }]}>
          <Vital value={time} label="Time" />
        </Pressable>
      )}
      <Vital value={volume.toLocaleString()} unit={settings.unit} label="Volume" style={wide(104)} />
      <Vital value={`${done}/${sets.length}`} label="Sets" style={wide(64)} />
      <LayoutAnimationConfig skipEntering>
        {heart ? (
          <Animated.View key="heart" entering={fadeIn(200)} exiting={fadeOut(200)} style={styles.last}>
            <Heart samples={heart} />
          </Animated.View>
        ) : (
          worked.length > 0 && (
            <Animated.View key="body" entering={fadeIn(200)} exiting={fadeOut(200)} style={styles.last}>
              <Glides as={live ? 'body' : null} style={styles.whole}>
                <Whole worked={worked} settings={settings} />
              </Glides>
            </Animated.View>
          )
        )}
      </LayoutAnimationConfig>
      {!live && duration.sheet}
    </View>
  );
}

type VitalProps = {
  value: string;
  unit?: string;
  label: string;
  /** What it is on another page too: see `Glides`. */
  as?: string;
  style?: object;
};

function Vital({ value, unit, label, as, style }: VitalProps) {
  const paper = usePaper();
  return (
    <View accessible accessibilityLabel={`${label}, ${value}${unit ? ` ${unit}` : ''}`} style={[styles.vital, style]}>
      <Glides as={as ?? null}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          maxFontSizeMultiplier={1.15}
          style={[styles.value, { color: paper.ink }]}>
          {value}
          {unit && <Text style={[styles.unit, { color: paper.dim }]}>{` ${unit}`}</Text>}
        </Text>
      </Glides>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.label, { color: paper.dim }]}>
        {label}
      </Text>
    </View>
  );
}

const LINE = { width: 116, height: 32, from: 0, to: 108, top: 3, tall: 21 };

/** The heart rate, beating as fast as the heart does, over the line of its last two minutes. */
function Heart({ samples }: { samples: HeartSample[] }) {
  const c = useColors();
  const [newestAt, bpm] = samples[samples.length - 1];
  const { lo, hi } = heartScale(samples);
  return (
    <View accessible accessibilityLabel={`Heart rate, ${bpm} beats per minute`} style={styles.heart}>
      <View style={styles.beats}>
        <Beating bpm={bpm}>
          <HeartGlyph size={17} colors={[c.heartHot, c.heart, c.heartDeep]} color={c.heart} />
        </Beating>
        <Text maxFontSizeMultiplier={1.15} style={[styles.value, { color: c.heartText }]}>
          {bpm}
        </Text>
      </View>
      <Canvas pointerEvents="none" style={styles.line}>
        <HeartLine
          samples={samples}
          from={newestAt - HEART_WINDOW}
          to={newestAt}
          lo={lo}
          hi={hi}
          top={LINE.top}
          width={LINE.to}
          height={LINE.tall}
          gap={LIVE_GAP}
          color={c.heart}
          lineWidth={1.9}
          area={[0.4, 0.12]}
          fade={0.85}
          dot={3}
        />
      </Canvas>
    </View>
  );
}

/** How large the heart is this far into a beat: it jumps, falls back and waits for the next. */
const beatAt = (into: number) => {
  'worklet';
  const part = into < 0.12 ? into / 0.12 : (into - 0.12) / 0.3;
  const out = 1 - (1 - part) * (1 - part);
  return into < 0.12 ? out : into < 0.42 ? 1 - out : 0;
};

function Beating({ bpm, children }: { bpm: number; children: React.ReactNode }) {
  const still = useReducedMotion();
  const rate = useSharedValue(bpm);
  useEffect(() => rate.set(bpm), [bpm, rate]);
  // It goes on from where it is, so a new reading changes how fast it beats and never cuts a beat short.
  const into = useSharedValue(0);
  useFrameCallback(({ timeSincePreviousFrame }) => {
    into.set((into.get() + ((timeSincePreviousFrame ?? 0) * rate.get()) / 60_000) % 1);
  }, !still);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.2 * beatAt(into.get()) }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const WHOLE = { width: 56, height: 58, scale: 0.56 };

/** The body, standing small, with the muscles the workout trains lit. */
function Whole({ worked, settings }: { worked: WorkedMuscle[]; settings: Settings }) {
  const { dark } = usePaper();
  const heat = useSharedValue(1);
  return (
    <Canvas pointerEvents="none" colorSpace="srgb" style={StyleSheet.absoluteFill}>
      <Group layer>
        <Group transform={[{ translateX: (WHOLE.width - FIGURE.width * WHOLE.scale) / 2 }, { scale: WHOLE.scale }]}>
          <Standing
            figure={facingWorked(worked) > 0 ? 'back' : 'front'}
            glow={glowOf(worked)}
            dark={dark}
            accent={settings.accent}
            heat={heat}
          />
        </Group>
        {/* It goes into the page at its foot. */}
        <Rect x={0} y={WHOLE.height - 16} width={WHOLE.width} height={16} blendMode="dstOut">
          <LinearGradient start={vec(0, WHOLE.height - 16)} end={vec(0, WHOLE.height)} colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 1)']} />
        </Rect>
      </Group>
    </Canvas>
  );
}

// ---- The sets

type MarksProps = Pick<Props, 'frame' | 'workout' | 'inHand'>;

/** A mark for every set, an exercise's together: done, the one in hand glowing, and those still to come. */
function Marks({ frame, workout, inHand }: MarksProps) {
  const paper = usePaper();
  const c = useColors();
  const count = workout.exercises.reduce((sum, e) => sum + e.sets.length, 0);
  // A long workout's stand closer.
  const close = count > 44;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.marks, { top: frame.marks, gap: close ? 5 : 8 }]}>
      {workout.exercises.map((entry) => (
        <View key={entry.id} style={[styles.group, { flex: entry.sets.length, gap: close ? 1.5 : 3 }]}>
          {entry.sets.map((set) => {
            const done = set.completed_at != null;
            const now = set.id === inHand && set.completed_at == null;
            return (
              <View
                key={set.id}
                style={[
                  styles.mark,
                  { backgroundColor: done ? paper.ink : now ? c.accent : paper.off },
                  now && { boxShadow: `0 0 9px 1px ${glowing(c.accent)}` },
                ]}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

const glowing = (accent: string) => `${accent}A6`;

const styles = StyleSheet.create({
  head: { position: 'absolute', left: 0, right: 0, top: 0 },
  bar: { position: 'absolute', left: 8, right: 16, height: 48, flexDirection: 'row', alignItems: 'center' },
  edge: { width: 12 },
  button: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  tool: { opacity: 0.8 },
  name: { flex: 1, height: 48, justifyContent: 'center' },
  nameText: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.44, padding: 0 },
  // An iPhone has all of a line's own room over what's typed, which would set it lower.
  typed: { lineHeight: undefined },
  finish: { minHeight: 36, marginLeft: 8, paddingHorizontal: 16, borderRadius: 18, borderCurve: 'continuous', justifyContent: 'center' },
  finishText: { fontSize: 17, fontWeight: '600', letterSpacing: -0.17 },
  vitals: { position: 'absolute', left: 20, right: 20, height: 44, flexDirection: 'row' },
  vital: { paddingRight: 6 },
  value: { fontSize: 20, lineHeight: 24, fontWeight: '700', letterSpacing: -0.56, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 14, fontWeight: '600', letterSpacing: -0.14 },
  label: { fontSize: 13, lineHeight: 18 },
  last: { flex: 1, height: 44 },
  heart: { flex: 1 },
  beats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5 },
  line: { position: 'absolute', right: -LINE.width + LINE.to + 2, top: 17, width: LINE.width, height: LINE.height },
  whole: { position: 'absolute', right: -6, top: -6, width: WHOLE.width, height: WHOLE.height },
  marks: { position: 'absolute', left: 20, right: 20, height: 3, flexDirection: 'row' },
  group: { flexDirection: 'row' },
  mark: { flex: 1, height: 3, borderRadius: 1.5 },
});
