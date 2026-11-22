import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { hour12 } from '@/components/time-sheet';
import { useColors } from '@/constants/theme';
import type { ExerciseTime } from '@/lib/exercise-time';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { formatTimeSpan } from '@/lib/reminder-times';

/** The workout the exercises' timelines are drawn against, and the room their times take. */
export type TimelineFrame = { started: number; ended: number; widest: string };

/**
 * The frame for a workout's exercise times: from its start to its end, or, while it runs, to its last
 * check. Every timeline's times take the room of the widest, so each track starts in line with the others.
 */
export function timelineFrame(
  workout: { started_at: number; ended_at: number | null },
  times: Map<string, ExerciseTime>,
): TimelineFrame {
  const spans = [...times.values()];
  return {
    started: workout.started_at,
    ended: workout.ended_at ?? Math.max(workout.started_at, ...spans.map((time) => time.end)),
    widest: spans
      .map((time) => formatTimeSpan(time.start, time.end, hour12, true).join(' – ').replace(/\d/g, '0'))
      .reduce((wide, label) => (label.length > wide.length ? label : wide), '00:00 – 00:00'),
  };
}

/** When an exercise ran, then the whole workout as a hairline with the exercise's stretch of it in the accent. */
export function ExerciseTimeline({ time, frame }: { time: ExerciseTime; frame: TimelineFrame }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const [from, to] = formatTimeSpan(time.start, time.end, hour12, true);
  const spoken = formatTimeSpan(time.start, time.end, hour12);
  const length = Math.max(frame.ended - frame.started, 1);
  // Placed in points, so a stretch too short to see keeps its 3pt and still ends inside the track.
  const dash = Math.max(3, ((time.end - time.start) / length) * width);
  const left = Math.max(0, Math.min(((time.start - frame.started) / length) * width, width - dash));
  return (
    <View style={styles.timeline}>
      {/* Read as part of the header, not a stop of its own; kept unflattened so it holds the label. */}
      <View accessibilityLabel={`From ${spoken[0]} to ${spoken[1]}`} collapsable={false}>
        <Text
          style={[styles.span, styles.sizer]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          accessibilityElementsHidden
          importantForAccessibility="no">
          {frame.widest}
        </Text>
        <Text
          style={[styles.span, StyleSheet.absoluteFill, { color: c.textSecondary }]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_TEXT_SCALE}>
          {from} – {to}
        </Text>
      </View>
      <View
        style={styles.track}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <View style={[styles.trackLine, { backgroundColor: c.track }]} />
        {width > 0 && <View style={[styles.dash, { left, width: dash, backgroundColor: c.accent }]} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  timeline: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  span: { fontSize: 13, fontVariant: ['tabular-nums'] },
  sizer: { opacity: 0 },
  track: { flex: 1, height: 12, justifyContent: 'center' },
  trackLine: { height: 1, borderRadius: 0.5 },
  dash: { position: 'absolute', top: 4.5, height: 3, borderRadius: 1.5 },
});
