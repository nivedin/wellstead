import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { fadeOut, riseIn } from '@/lib/motion';
import { useSeconds } from '@/lib/one/use-seconds';
import { spokenTime } from '@/lib/one/words';
import { formatDuration } from '@/lib/units';

import type { Table } from './use-table';

type Props = Pick<Table, 'rest' | 'hold'> & {
  /** How wide the line under the time is. */
  width: number;
};

const never = ReduceMotion.Never;
const evenly = Easing.linear;
/** How long the line takes to fill for a rest that's just begun, and to go where a change to one puts it. */
const FILLS = 560;
const CHANGES = 300;

const share = (part: number, whole: number) => Math.min(1, Math.max(0, part / whole));

/** What's left of a rest, or how long a set has been held: large, on a line that draws in with the one and fills with the other. */
export function Clock({ rest, hold, width }: Props) {
  const c = useColors();
  const paper = usePaper();
  const still = useReducedMotion();
  const left = useSeconds(rest?.endsAt ?? null, true);
  const held = useSeconds(hold && hold.over === null ? hold.startedAt : null);
  // Never more than the whole rest: a phone's clock and the one it was started by can differ.
  const seconds = rest ? Math.min(rest.total, left) : (hold?.over ?? held);

  // Come back to in the middle, the line is where it would be.
  const part = useSharedValue(0);
  const first = useRef(true);
  const [endsAt, total] = [rest?.endsAt, rest?.total];
  const [startedAt, goal, over] = [hold?.startedAt, hold?.goal, hold?.over];
  useEffect(() => {
    const opens = first.current;
    first.current = false;
    if (endsAt !== undefined && total !== undefined) {
      const [remains, all] = [Math.max(0, endsAt - Date.now()), total * 1000];
      const begun = opens && all - remains < 1500;
      if (opens && !begun) part.set(share(remains, all));
      const takes = Math.min(remains, begun ? FILLS : CHANGES);
      part.set(
        withSequence(
          never,
          withTiming(share(remains - takes, all), { duration: takes, easing: Easing.out(Easing.cubic), reduceMotion: never }),
          withTiming(0, { duration: remains - takes, easing: evenly, reduceMotion: never }),
        ),
      );
    } else if (startedAt !== undefined && goal !== undefined) {
      if (over != null) return cancelAnimation(part);
      const so = Date.now() - startedAt;
      part.set(share(so, goal * 1000));
      part.set(withTiming(1, { duration: Math.max(0, goal * 1000 - so), easing: evenly, reduceMotion: never }));
    }
  }, [endsAt, total, startedAt, goal, over, part]);

  // In steps of a pixel or so: drawn again with every frame, it would keep the phone busy all through a rest.
  const steps = Math.round(width * 2);
  const at = useDerivedValue(() => Math.round(part.get() * steps) / steps);
  const line = useAnimatedStyle(() => ({ transform: [{ scaleX: at.get() }] }));
  const end = useAnimatedStyle(() => ({ opacity: at.get() > 0 ? 1 : 0, transform: [{ translateX: at.get() * width - END }] }));

  return (
    <Animated.View
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`${rest ? 'Rest' : 'Time'}, ${spokenTime(seconds)}${rest ? ' left' : ''}`}
      entering={riseIn(10, still).duration(280).delay(60)}
      exiting={fadeOut(140)}
      style={[styles.clock, { width }]}>
      <Text allowFontScaling={false} style={[styles.time, { color: paper.ink }]}>
        {formatDuration(seconds)}
      </Text>
      <View style={[styles.line, { backgroundColor: paper.off }]}>
        <Animated.View style={[styles.line, styles.left, { experimental_backgroundImage: `linear-gradient(90deg, ${c.accent}, ${c.accentEnd})` }, line]} />
        <Animated.View style={[styles.end, { backgroundColor: c.accentEnd, boxShadow: `0 0 12px 2px ${c.accentEnd}A6` }, end]} />
      </View>
    </Animated.View>
  );
}

/** The line's end, which glows. */
const END = 12;

const styles = StyleSheet.create({
  clock: { alignItems: 'center' },
  time: {
    fontSize: 76,
    lineHeight: 78,
    fontWeight: '700',
    letterSpacing: -3.4,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  line: { alignSelf: 'stretch', height: 3, borderRadius: 1.5 },
  left: { transformOrigin: '0% 50%' },
  end: { position: 'absolute', left: 0, top: 0, width: END, height: 3, borderRadius: 1.5 },
});
