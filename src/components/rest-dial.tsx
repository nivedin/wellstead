import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Path,
  Shadow,
  Skia,
  SweepGradient,
  vec,
} from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { Easing, useDerivedValue, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { Sheet } from '@/components/sheet';
import { radius, spacing, useColors } from '@/constants/theme';
import { DIAL_STEP, DIAL_TURN, dialAngle, dialDrag, dialSeconds, dialStep } from '@/lib/dial';
import { formatDuration } from '@/lib/units';

const SIZE = 264;
const CENTER = SIZE / 2;
const STROKE = 22;
const KNOB = 15;
/** The ring's centre line, leaving room for the knob and its shadow. */
const RING = CENTER - KNOB - 4;
/** Tick marks sit inside the ring, as on a clock face: one for each 5 seconds, a longer one for each minute. */
const TICKS = RING - STROKE / 2 - 11;
const TICK = 6;
const MINUTE_TICK = 10;
const NUMERALS = TICKS - 18;
const MINUTES = DIAL_TURN / 60;
const FULL = 2 * Math.PI;
/** A touch nearer the centre than this isn't on the dial: an angle there means little. */
const REACH = RING * 0.45;
/** A touch this near the knob picks it up where it is; one elsewhere on the ring brings it there. */
const GRAB = 0.3;
/** The rests most often wanted, a tap away under the dial. */
const REST_PRESETS = [60, 90, 120, 150, 180];

const ring = Skia.Path.Circle(CENTER, CENTER, RING);
const ticks = Skia.Path.Circle(CENTER, CENTER, TICKS);
const minuteTicks = Skia.Path.Circle(CENTER, CENTER, TICKS - (MINUTE_TICK - TICK) / 2);
const every = (path: number, count: number, width: number) => [width, (FULL * path) / count - width];
const tickDashes = every(TICKS, DIAL_TURN / DIAL_STEP, 1.5);
const minuteDashes = every(TICKS - (MINUTE_TICK - TICK) / 2, MINUTES, 2.5);
const center = vec(CENTER, CENTER);
// Skia's circle starts at three o'clock.
const fromTop = [{ rotate: -Math.PI / 2 }];

const numerals = Array.from({ length: MINUTES }, (_, i) => {
  const angle = ((i + 1) / MINUTES) * FULL;
  return {
    title: String(i + 1),
    left: CENTER + NUMERALS * Math.sin(angle) - 14,
    top: CENTER - NUMERALS * Math.cos(angle) - 10,
  };
});

type Props = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** The time the dial opens on. */
  seconds: number;
  /** The button's title, for what choosing does here: "Start" or "Done". */
  action: string;
  onDone: (seconds: number) => void;
  /** The least it can be set to. Zero, shown as Off, unless the time is for starting a timer now. */
  min?: number;
  /** Times a tap away under the dial. The usual rests, unless what's set here isn't a rest between sets. */
  presets?: number[];
  /** A second choice under the button, for a rest time that can follow another: "Default (1:30)". */
  other?: { title: string; onPress: () => void };
};

/**
 * Setting a rest time, or an interval's work time, on a clock face: the knob is dragged round the
 * ring, a tick for each 5 seconds, and one turn is 5 minutes. A preset under it turns the knob there.
 */
export function RestDial({ visible, onClose, title = 'Rest Timer', onDone, other, ...dial }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} fixed>
      <Dial
        {...dial}
        label={title}
        onDone={(seconds) => {
          onClose();
          onDone(seconds);
        }}
        other={
          other && {
            title: other.title,
            onPress: () => {
              onClose();
              other.onPress();
            },
          }
        }
      />
    </Sheet>
  );
}

/** A rest time as it's written on a row or a chip. */
export function restTitle(seconds: number) {
  return seconds === 0 ? 'Off' : formatDuration(seconds);
}

type OwnProps = Pick<Props, 'visible' | 'onClose'> & {
  /** The time set here, or null while it follows `fallback`. */
  own: number | null;
  fallback: number;
  onChange: (seconds: number | null) => void;
};

/** The dial for a rest time that follows another until it's set: an exercise's own, or one template's. */
export function OwnRestDial({ visible, onClose, own, fallback, onChange }: OwnProps) {
  return (
    <RestDial
      visible={visible}
      onClose={onClose}
      seconds={own ?? fallback}
      action="Done"
      onDone={onChange}
      other={own == null ? undefined : { title: `Use Default (${restTitle(fallback)})`, onPress: () => onChange(null) }}
    />
  );
}

/** `label` names what's being set, for a screen reader. */
function Dial({
  label,
  seconds,
  action,
  onDone,
  min = 0,
  presets = REST_PRESETS,
  other,
}: Omit<Props, 'visible' | 'onClose' | 'title'> & { label: string }) {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  const still = useReducedMotion();
  const [start] = useState(() => Math.min(Math.max(seconds, min), DIAL_TURN));
  const [shown, setShown] = useState(start);

  /** What the ring shows, which glides; `raw` is where the finger has it, between ticks. */
  const value = useSharedValue(still ? start : min);
  const raw = useSharedValue(start);
  const set = useSharedValue(start);
  const last = useSharedValue(0);
  const held = useSharedValue(false);
  const press = useSharedValue(0);

  useEffect(() => {
    if (!still) value.set(withTiming(start, { duration: 450, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
  }, [still, start, value]);

  const tick = (next: number) => {
    // A minute lands a little firmer than the ticks between.
    if (next % 60 === 0) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    else Haptics.selectionAsync();
    setShown(next);
  };

  const moveTo = (next: number, glide: boolean) => {
    'worklet';
    if (next === set.get()) return;
    set.set(next);
    value.set(glide ? withTiming(next, { duration: 160, easing: Easing.out(Easing.cubic) }) : next);
    scheduleOnRN(tick, next);
  };

  const pan = usePanGesture({
    minDistance: 0,
    onBegin: (e) => {
      'worklet';
      const x = e.x - CENTER;
      const y = e.y - CENTER;
      held.set(Math.hypot(x, y) > REACH);
      if (!held.get()) return;
      const angle = dialAngle(x, y);
      last.set(angle);
      press.set(withTiming(1, { duration: 100 }));
      const knob = (set.get() / DIAL_TURN) * FULL;
      const away = Math.abs(angle - knob) % FULL;
      if (Math.min(away, FULL - away) < GRAB) {
        raw.set(set.get());
        return;
      }
      const next = Math.max(dialSeconds(angle, set.get()), min);
      raw.set(next);
      moveTo(next, true);
    },
    onUpdate: (e) => {
      'worklet';
      if (!held.get()) return;
      const angle = dialAngle(e.x - CENTER, e.y - CENTER);
      raw.set(dialDrag(raw.get(), last.get(), angle, min));
      last.set(angle);
      moveTo(dialStep(raw.get()), false);
    },
    onFinalize: () => {
      'worklet';
      press.set(withTiming(0, { duration: 160 }));
    },
  });

  const end = useDerivedValue(() => value.get() / DIAL_TURN);
  const knobX = useDerivedValue(() => CENTER + RING * Math.sin(end.get() * FULL));
  const knobY = useDerivedValue(() => CENTER - RING * Math.cos(end.get() * FULL));
  const knobRadius = useDerivedValue(() => KNOB + press.get() * 2);

  const jump = (next: number, glide: boolean) => {
    raw.set(next);
    set.set(next);
    value.set(glide ? withTiming(next, { duration: 280, easing: Easing.bezier(0.23, 1, 0.32, 1) }) : next);
    setShown(next);
  };

  const nudge = (by: number) => jump(Math.min(Math.max(shown + by, min), DIAL_TURN), false);

  const preset = (next: number) => {
    if (next === shown) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    jump(next, !still);
  };

  const faint = dark ? 'rgba(235, 235, 245, 0.28)' : 'rgba(60, 60, 67, 0.28)';
  const time = restTitle(shown);

  return (
    <>
      <GestureDetector gesture={pan}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: time }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 15 : -15)}
          style={styles.dial}>
          <View style={[styles.track, { borderColor: c.sheetGroup }]} />
          <Canvas style={StyleSheet.absoluteFill}>
            <Group transform={fromTop} origin={center}>
              <Path path={ticks} style="stroke" strokeWidth={TICK} color={faint}>
                <DashPathEffect intervals={tickDashes} phase={0.75} />
              </Path>
              <Path path={minuteTicks} style="stroke" strokeWidth={MINUTE_TICK} color={faint}>
                <DashPathEffect intervals={minuteDashes} phase={1.25} />
              </Path>
              {/* The ticks the time has passed take the accent, so the face fills with the ring. */}
              <Path path={ticks} style="stroke" strokeWidth={TICK} color={c.accent} start={0} end={end}>
                <DashPathEffect intervals={tickDashes} phase={0.75} />
              </Path>
              <Path path={minuteTicks} style="stroke" strokeWidth={MINUTE_TICK} color={c.accent} start={0} end={end}>
                <DashPathEffect intervals={minuteDashes} phase={1.25} />
              </Path>
              <Path path={ring} style="stroke" strokeWidth={STROKE} strokeCap="round" start={0} end={end}>
                {/* Back to the first colour at the end, so the round cap at the top doesn't take the last. */}
                <SweepGradient
                  c={center}
                  colors={[c.accentFill, c.accentBright, c.accentFill]}
                  positions={[0, 0.94, 1]}
                />
              </Path>
            </Group>
            <Circle cx={knobX} cy={knobY} r={knobRadius} color="#FFFFFF">
              <Shadow dx={0} dy={1} blur={4} color="rgba(0, 0, 0, 0.35)" />
            </Circle>
          </Canvas>
          {numerals.map(({ title, left, top }) => (
            <Text key={title} allowFontScaling={false} style={[styles.numeral, { left, top, color: c.textSecondary }]}>
              {title}
            </Text>
          ))}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.middle]}>
            <Text allowFontScaling={false} style={[styles.time, { color: shown === 0 ? c.textSecondary : c.text }]}>
              {time}
            </Text>
          </View>
        </View>
      </GestureDetector>
      <View style={styles.presets}>
        {presets.map((seconds) => (
          <Chip
            key={seconds}
            sheet
            title={formatDuration(seconds)}
            selected={seconds === shown}
            onPress={() => preset(seconds)}
          />
        ))}
      </View>
      <View style={styles.actions}>
        <Button title={action} onPress={() => onDone(shown)} />
        {other && <Button title={other.title} variant="plain" onPress={other.onPress} />}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  dial: { width: SIZE, height: SIZE, alignSelf: 'center' },
  track: {
    position: 'absolute',
    left: CENTER - RING - STROKE / 2,
    top: CENTER - RING - STROKE / 2,
    width: (RING + STROKE / 2) * 2,
    height: (RING + STROKE / 2) * 2,
    borderWidth: STROKE,
    borderRadius: radius.pill,
  },
  numeral: {
    position: 'absolute',
    width: 28,
    height: 20,
    lineHeight: 20,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  middle: { alignItems: 'center', justifyContent: 'center' },
  time: { fontSize: 40, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  // From one edge of the button under them to the other.
  presets: { flexDirection: 'row', justifyContent: 'space-between' },
  actions: { gap: spacing.xs },
});
