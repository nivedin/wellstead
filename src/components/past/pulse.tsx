import { useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { EDGE, Section, words } from '@/components/tabs/parts';
import { hour12 } from '@/components/time-sheet';
import { useColors } from '@/constants/theme';
import { heartSummary, type HeartSample } from '@/lib/heart';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn } from '@/lib/motion';
import { momentsOf, type Read } from '@/lib/past-workout';
import { formatReminderTime, formatTimeSpan } from '@/lib/reminder-times';

import { momentsAcross, Timeline } from './timeline';

type Props = {
  heart: HeartSample[];
  /** At the moment that's read, when there's one: null where the heart isn't known. */
  bpm?: number | null;
  clock?: string;
};

/** How hard the heart went: over all of a workout, or at the moment that's read. */
export function Pulse({ heart, bpm, clock }: Props) {
  const c = useColors();
  const paper = usePaper();
  const all = heartSummary(heart);
  if (!all) return null;
  const reads = clock !== undefined;
  const text = [words.small, { color: paper.dim }];
  const figure = [words.strong, { color: c.heartText }];
  return (
    <Animated.View
      // Read after the rest, and on iPhone again as an Apple Watch's readings arrive: it fades in.
      entering={fadeIn(200)}
      accessible
      accessibilityLabel={`Heart rate. Average ${all.average}, max ${all.max} beats per minute.`}
      style={styles.pulse}>
      <Icon filled ios="heart.fill" android="favorite" size={14} color={c.heart} />
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={text}>
        <Text style={figure}>{reads ? (bpm ?? '–') : all.average}</Text>
        {reads ? ' bpm' : ' average'}
      </Text>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[text, styles.far]}>
        {reads ? (
          clock
        ) : (
          <>
            <Text style={figure}>{all.max}</Text> max
          </>
        )}
      </Text>
    </Animated.View>
  );
}

const clock = (ms: number) => {
  const d = new Date(ms);
  return formatReminderTime({ hour: d.getHours(), minute: d.getMinutes() }, hour12);
};

/** The heart through a workout, which a finger along it reads. */
export function HeartRate({ heart, from, to }: { heart: HeartSample[]; from: number; to: number }) {
  const { width } = useWindowDimensions();
  const wide = width - 2 * EDGE;
  const moments = useMemo(() => momentsOf(from, to, momentsAcross(wide), [], heart), [from, to, wide, heart]);
  const [read, setRead] = useState<Read | null>(null);
  const moment = read ? moments[read.moment] : undefined;
  return (
    <Section wide title="Heart Rate">
      <Pulse heart={heart} bpm={moment && moment.bpm} clock={moment && clock(moment.at)} />
      <Timeline
        from={from}
        to={to}
        beads={[]}
        heart={heart}
        moments={moments}
        width={wide}
        read={read}
        onRead={setRead}
        say={() => ''}
        ends={formatTimeSpan(from, to, hour12)}
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  pulse: { minHeight: 20, flexDirection: 'row', alignItems: 'center', gap: 5 },
  far: { marginLeft: 'auto' },
});
